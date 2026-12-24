import { and, asc, desc, eq, gte, lt, ne, not, type SQL } from "drizzle-orm";
import * as v from "valibot";

import { currentDay } from "#lib/dates.ts";
import { createOrders } from "#lib/orders/server/index.ts";
import { email } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { outdated, refuseIfChanged, versionsOf } from "#lib/server/activity/version.ts";
import {
	currentTenant,
	currentCustomer,
	idInTenant,
	idsInTenant,
	inTenant,
	ofCustomer,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { withTenantRefs } from "#lib/server/db/columns.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { customer, order } from "#lib/server/db/schema.ts";
import { mailAfterCommit, mailLink } from "#lib/server/mail/index.ts";
import { nextNumber } from "#lib/server/numbering.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { inServerZone } from "#lib/server/time-zone.ts";
import { applyQuotedMaterials, checkQuotedMaterials } from "#modules/materials/api/lines.server.ts";
import { material } from "#modules/materials/api/tables.server.ts";

import type { draft, decision, sending } from "../fields.ts";
import { type Line, numbering } from "../model.ts";
import { stateSql, totalSql } from "./list-sql.ts";
import { quotation as q } from "./schema.ts";

type Offer = typeof q.$inferSelect;
const subject = (row: Offer) => ({ type: "quotation" as const, id: row.id, label: row.number });
const expired = (row: Pick<Offer, "expires">) =>
	Temporal.PlainDate.compare(row.expires, inServerZone(currentDay)) < 0;
const close = () => new Refused(m.quotations_closed());
const missing = () => m.quotations_missing();
const parts = (lines: Line[]) =>
	lines.flatMap(({ materialId, quantity, unitPrice }) =>
		materialId ? [{ materialId, quantity, unitPrice }] : [],
	);
const customerScope = async () => and(ofCustomer(await currentCustomer(), q), ne(q.state, "draft"));

/** The offers the customer can still answer: sent, and valid today. */
const awaitingAnswer = () => and(eq(q.state, "sent"), gte(q.expires, inServerZone(currentDay)))!;

// An offer is company-wide. The linked work order can later be restricted to a site.
// Return only the document, never a site-restricted order id or number.
async function customerOffers(which: SQL) {
	const rows = await db
		.select({
			id: q.id,
			recipient: q.recipient,
			number: q.number,
			version: q.version,
			state: q.state,
			title: q.title,
			expires: q.expires,
			lines: q.lines,
			selected: q.selected,
			discount: q.discount,
			signer: q.signer,
			signature: q.signature,
			decidedAt: q.decidedAt,
		})
		.from(q)
		.where(and(await customerScope(), which))
		.orderBy(desc(q.id));
	return rows.map((offer) => ({
		...offer,
		company: currentTenant().name,
		expired: expired(offer),
	}));
}

/** The customer's offers that await an answer, the newest first. */
export const openOffers = () => customerOffers(awaitingAnswer());

/** One of the customer's offers, whatever became of it; a 404 for a draft or someone else's. */
export async function customerOffer(id: number) {
	return orNotFound(await customerOffers(eq(q.id, id)), missing());
}

/** How many earlier offers the portal lists at a time. */
const PAGE = 20;

/**
 * A page of the customer's other offers (answered, expired or replaced) in brief, the newest first,
 * `before` an id: the previous page's `older`, if there are more.
 */
export async function earlierOffers(before?: number) {
	const rows = await db
		.select({
			id: q.id,
			number: q.number,
			version: q.version,
			title: q.title,
			expires: q.expires,
			state: stateSql(),
			total: totalSql(),
		})
		.from(q)
		.where(and(await customerScope(), not(awaitingAnswer()), before ? lt(q.id, before) : undefined))
		.orderBy(desc(q.id))
		.limit(PAGE + 1);
	const offers = rows.slice(0, PAGE);
	return { offers, older: rows.length > PAGE ? offers.at(-1)!.id : null };
}

/** The offers, each with the `logVersion` its edit and send forms check (`refuseIfChanged()`). */
export async function offers(orderId?: number, number?: string) {
	const named = await db
		.select({ id: q.id })
		.from(q)
		.where(
			and(
				inTenant(q),
				number !== undefined ? eq(q.number, number) : undefined,
				orderId ? eq(q.orderId, orderId) : undefined,
			),
		);
	const ids = named.map((one) => one.id);
	const versions = await versionsOf(db, "quotation", ids);
	const rows = await db
		.select({ offer: q, orderNumber: order.number, email: customer.email })
		.from(q)
		.innerJoin(...tenantJoin(customer, q.customerId))
		.leftJoin(...tenantJoin(order, q.orderId))
		.where(idsInTenant(q, ids))
		.orderBy(desc(q.id));
	return rows.map(({ offer, orderNumber, email }) => ({
		...offer,
		/** Where the customer gets it: what the send form shows and posts back. */
		email,
		logVersion: versions.get(offer.id) ?? 0,
		orderNumber,
		company: currentTenant().name,
		expired: expired(offer),
	}));
}
/** What a quotation is made of: the tenant's customers and its catalogue. */
export async function choices() {
	const [clients, catalog] = await Promise.all([
		db
			.select({ id: customer.id, name: customer.name })
			.from(customer)
			.where(inTenant(customer))
			.orderBy(asc(customer.name)),
		db
			.select({
				id: material.id,
				name: material.name,
				price: material.unitPrice,
				sku: material.sku,
			})
			.from(material)
			.where(inTenant(material))
			.orderBy(asc(material.name)),
	]);
	return { clients, catalog };
}
export async function office(number: string) {
	const items = await offers(undefined, number);
	orNotFound(items, missing());
	return { items };
}
async function find(tx: Transaction, id: number) {
	return orNotFound(await tx.select().from(q).where(idInTenant(q, id)), missing());
}

export function save({
	previous,
	version,
	customerId,
	title,
	expires,
	discount,
	lines,
}: v.InferOutput<typeof draft>) {
	return db.transaction(async (tx) => {
		const { organizationId } = currentTenant();
		const old = previous ? await find(tx, previous) : null;
		if (
			old &&
			(old.customerId !== customerId || !["draft", "sent", "rejected"].includes(old.state))
		)
			throw close();
		if (old) await refuseIfChanged(tx, { type: "quotation", id: old.id }, version);
		const client = orNotFound(
			await tx
				.select({ name: customer.name })
				.from(customer)
				.where(idInTenant(customer, customerId)),
			m.orders_unknown_customer(),
		);
		const items = parts(lines);
		if (
			expired({ expires }) ||
			lines.some((line) => (line.kind === "material") !== !!line.materialId) ||
			new Set(items.map((item) => item.materialId)).size !== items.length
		)
			throw new Refused(m.quotations_invalid());
		await checkQuotedMaterials(tx, items);
		const values = { customerId, title, expires, discount, lines, recipient: client.name };
		if (old?.state === "draft") {
			await tx.update(q).set(values).where(idInTenant(q, old.id));
			await recordActivity(tx, {
				action: "updated",
				subject: subject(old),
				before: old,
				after: values,
			});
			return;
		}
		if (old) {
			await tx.update(q).set({ state: "replaced" }).where(idInTenant(q, old.id));
			await recordActivity(tx, {
				action: "updated",
				subject: subject(old),
				before: { state: old.state },
				after: { state: "replaced" },
			});
		}
		const number =
			old?.number ?? (await nextNumber(tx, { format: numbering, table: q, column: q.number }));
		const [made] = await tx
			.insert(q)
			.values({
				...values,
				organizationId,
				number,
				version: (old?.version ?? 0) + 1,
				state: "draft",
				selected: [],
			})
			.returning();
		await recordActivity(tx, { action: "created", subject: subject(made) });
	});
}

/**
 * Sends the offer as it was shown, at `version`, to the `address` that was shown: refused if either
 * changed since. Answers whether the mail went out.
 */
export async function publish({ id, version, address: shown }: v.InferOutput<typeof sending>) {
	const delivered = await db.transaction(async (tx) => {
		const row = await find(tx, id);
		if (expired(row) || !(row.state === "draft" || row.state === "sent")) throw close();
		await refuseIfChanged(tx, { type: "quotation", id }, version);
		await checkQuotedMaterials(tx, parts(row.lines));
		const [client] = await tx
			.select({ address: customer.email })
			.from(customer)
			.where(idInTenant(customer, row.customerId));
		if (client.address !== shown) throw outdated(m.common_save_changed());
		const address = v.safeParse(email(), client.address);
		if (!address.success) throw new Refused(m.validation_email_invalid());
		const mail = {
			to: address.output,
			subject: m.quotations_offer() + " " + row.number,
			text: m.quotations_mail() + "\n\n" + mailLink("/quotations/portal#offer-" + id),
		};
		await tx.update(q).set({ state: "sent" }).where(idInTenant(q, id));
		await recordActivity(tx, {
			action: row.state === "sent" ? "resent" : "sent",
			subject: subject(row),
		});
		return mailAfterCommit([mail]);
	});
	return delivered();
}

export function decide({ id, answer, signer, signature, choices }: v.InferOutput<typeof decision>) {
	return db.transaction(async (tx) => {
		const row = orNotFound(
			await tx
				.select()
				.from(q)
				.where(and(await customerScope(), eq(q.id, id))),
			missing(),
		);
		if (row.state !== "sent" || expired(row)) throw close();
		const accepted = answer === "accept";
		const selected = accepted
			? [...new Set(choices.filter((c) => c.include).map((c) => c.index))]
			: [];
		if (selected.some((index) => !row.lines[index]?.optional))
			throw new Refused(m.quotations_invalid());
		const state = accepted ? "accepted" : "rejected";
		// Claim this exact version before creating anything. A refused material or hook rolls it back.
		const [claimed] = await tx
			.update(q)
			.set({ state, signer, signature, selected, decidedAt: Temporal.Now.instant() })
			.where(and(idInTenant(q, id), eq(q.state, "sent")))
			.returning({ id: q.id });
		if (!claimed) throw close();
		if (accepted) {
			const lines = row.lines.filter((line, i) => !line.optional || selected.includes(i));
			if (!lines.length) throw new Refused(m.quotations_invalid());
			const description = [row.title, ...lines.map((line) => line.description)].join("\n");
			const [created] = await createOrders(tx, [
				{
					customerId: row.customerId,
					description,
					type: "repair",
					status: "quote",
					customerReference: row.number,
				},
			]);
			await applyQuotedMaterials(tx, created, parts(lines));
			await tx
				.update(q)
				.set(withTenantRefs(currentTenant().organizationId, { orderId: created.id }))
				.where(idInTenant(q, id));
		}
		await recordActivity(tx, { action: accepted ? "accepted" : "rejected", subject: subject(row) });
	});
}
