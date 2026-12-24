/**
 * The demo tenants' own statuses and automations: what an engineer runs into (parts to wait for, a
 * customer who isn't home), with a mail or an alert that follows. Some open orders got one. The
 * reminder before a visit starts switched off, so the demo's daily run mails nobody.
 */
import { and, asc, eq } from "drizzle-orm";

import { insertRows } from "#lib/server/db/parameters.ts";
import { order } from "#lib/server/db/schema.ts";
import { HOUR, now } from "#lib/server/db/seed/clock.ts";
import { defineSeed } from "#lib/server/db/seed/module-seed.ts";
import { toMoment } from "#lib/server/db/seed/temporal.ts";

import { automation, orderProgress, progressStatus } from "./schema.ts";

const statuses = [
	{ name: "Wacht op onderdelen", tone: "warning", engineers: true, customers: true },
	{ name: "Onderdelen binnen", tone: "success", engineers: false, customers: true },
	{ name: "Klant niet aanwezig", tone: "danger", engineers: true, customers: false },
	{ name: "Vervolgafspraak nodig", tone: "info", engineers: true, customers: false },
] as const;

export default defineSeed({
	async run({ tx, tenants }) {
		for (const { id: organizationId } of tenants) {
			const [waiting, arrived, absent] = await tx
				.insert(progressStatus)
				.values(statuses.map((status, position) => ({ ...status, position, organizationId })))
				.returning({ id: progressStatus.id });
			const none = { organizationId, toCustomer: false, toReporter: false, toEngineers: false };
			await insertRows(tx, automation, [
				{
					...none,
					name: "Klant vertellen dat we op onderdelen wachten",
					enabled: true,
					trigger: "status",
					statusId: waiting.id,
					toCustomer: true,
					subject: "Opdracht {{order}} wacht op onderdelen",
					body: "Beste {{contact}},\n\nVoor opdracht {{order}} ({{description}}) hebben we onderdelen besteld. Zodra ze binnen zijn, plannen we een nieuw bezoek.\n\nVolg de opdracht: {{link}}\n\nMet vriendelijke groet,\n{{company}}",
					alert: false,
				},
				{
					...none,
					name: "Kantoor belt de klant",
					enabled: true,
					trigger: "status",
					statusId: absent.id,
					alert: true,
				},
				{
					...none,
					name: "Herinnering voor het bezoek",
					enabled: false,
					trigger: "date",
					dateField: "scheduledFor",
					days: -1,
					toCustomer: true,
					subject: "Morgen komen we langs",
					body: "Beste {{contact}},\n\n{{engineer}} komt {{date}} om {{time}} voor: {{description}}.\n\nMet vriendelijke groet,\n{{company}}",
					alert: false,
				},
			]);
			const jobs = await tx
				.select({ id: order.id })
				.from(order)
				.where(and(eq(order.organizationId, organizationId), eq(order.status, "in_progress")))
				.orderBy(asc(order.id))
				.limit(3);
			await insertRows(
				tx,
				orderProgress,
				jobs.map(({ id }, i) => ({
					organizationId,
					orderId: id,
					statusId: [waiting, arrived, absent][i].id,
					note: i ? null : "Veerset besteld, levertijd twee dagen.",
					userName: "Planning",
					createdAt: toMoment(new Date(now.getTime() - (5 + i) * HOUR)),
				})),
			);
		}
	},
});
