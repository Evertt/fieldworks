/** The mails of an automation about an order: one per person, its text filled in for them. */
import { and, eq } from "drizzle-orm";

import { formatDate, formatTime } from "#lib/i18n/index.ts";
import { colleaguesOf } from "#lib/orders/server/index.ts";
import { mayRead } from "#lib/server/access/index.ts";
import { viewerIn } from "#lib/server/access/viewer.ts";
import {
	currentTenant,
	idInTenant,
	idsInTenant,
	inTenant,
	orderMailReaders,
} from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { customer, engineer, type order, orderRequest, user } from "#lib/server/db/schema.ts";
import { escapeHtml, type Mail, mailLink } from "#lib/server/mail/index.ts";

import { fillIn, type Variable } from "../template.ts";
import { progressOf } from "./progress.ts";
import type { Rule } from "./rule.ts";
import { progressStatus, orderProgress } from "./schema.ts";

type Job = typeof order.$inferSelect;

/** Who reported `job` in the portal, if they may still read it. */
async function reporterOf(tx: Transaction, job: Job) {
	const [found] = await tx
		.select({ id: user.id, name: user.name, email: user.email })
		.from(orderRequest)
		.innerJoin(user, eq(user.id, orderRequest.userId))
		.where(and(inTenant(orderRequest), eq(orderRequest.orderId, job.id)));
	if (!found) return undefined;
	const contact = await viewerIn(currentTenant().organizationId, found.id);
	const reads =
		contact?.audience === "customer" && (await mayRead({ type: "order", id: job.id }, contact));
	return reads ? found : undefined;
}

export async function mailsFor(
	tx: Transaction,
	rule: NonNullable<Rule["mail"]>,
	job: Job,
	{ key, note }: { key: string; note: string | null },
): Promise<Mail[]> {
	const { subject, body } = rule;
	const [client] = await tx
		.select({ name: customer.name, contact: customer.contactName, email: customer.email })
		.from(customer)
		.where(idInTenant(customer, job.customerId));
	const team = [
		...(job.engineerId ? [job.engineerId] : []),
		...(await colleaguesOf([job.id], tx)).map(({ id }) => id),
	];
	const engineers = team.length
		? await tx
				.select({ id: engineer.id, name: engineer.name, email: engineer.email })
				.from(engineer)
				.where(and(idsInTenant(engineer, team), eq(engineer.active, true)))
		: [];
	const [current] = await progressOf(job.id, undefined, tx).limit(1);
	const [request] = await tx
		.select({ userId: orderRequest.userId })
		.from(orderRequest)
		.where(and(inTenant(orderRequest), eq(orderRequest.orderId, job.id)));
	const [visible] = await progressOf(job.id, eq(progressStatus.customers, true), tx).limit(1);
	const [trigger] =
		note && key.startsWith("status:")
			? await progressOf(
					job.id,
					and(eq(orderProgress.id, Number(key.slice(7))), eq(progressStatus.customers, true)),
					tx,
				).limit(1)
			: [];
	const values: Partial<Record<Variable, string>> = {
		order: job.number,
		customer: client.name,
		description: job.description,
		status: current?.name,
		note: note ?? undefined,
		date: job.scheduledFor ? formatDate(job.scheduledFor) : undefined,
		time: job.scheduledFor ? formatTime(job.scheduledFor) : undefined,
		engineer: engineers.find(({ id }) => id === job.engineerId)?.name,
		company: currentTenant().name,
	};
	const number = encodeURIComponent(job.number);
	const reporter = rule.toReporter ? await reporterOf(tx, job) : undefined;
	const people = [
		...(reporter ? [{ ...reporter, path: `/portal/orders/${number}` }] : []),
		...(rule.toCustomer && request?.userId !== null
			? [{ name: client.contact, email: client.email, path: `/portal/orders/${number}` }]
			: []),
		...(rule.toEngineers ? engineers.map((one) => ({ ...one, path: `/my/${number}` })) : []),
		...(rule.address ? [{ name: "", email: rule.address, path: `/orders/${number}` }] : []),
	].filter(({ email }) => email);
	// Someone who is two of them gets it once.
	const each = new Map(people.toReversed().map((one) => [one.email.toLowerCase(), one]));
	const portal = [...each]
		.filter(([, person]) => person.path.startsWith("/portal/"))
		.map(([address]) => address);
	const readers = portal.length ? await orderMailReaders(tx, job, portal) : new Set<string>();
	return [...each.values()].map(({ name, email, path }) => {
		// Mail to a portal address follows the same visibility as the customer timeline.
		const own = {
			...values,
			...(path.startsWith("/portal/") && {
				status: visible?.name,
				description: readers.has(email.toLowerCase()) ? values.description : undefined,
				note: readers.has(email.toLowerCase()) ? (trigger?.note ?? undefined) : undefined,
				engineer: values.engineer?.split(" ")[0],
			}),
			contact: name,
			link: mailLink(path),
		};
		const text = fillIn(body, own);
		return {
			to: email,
			// One line: a header has no more.
			subject: fillIn(subject, own).replace(/\s+/g, " ").trim(),
			text,
			html: text
				.split(/\n{2,}/)
				.map((part) => `<p>${escapeHtml(part).replaceAll("\n", "<br>")}</p>`)
				.join("\n"),
		};
	});
}
