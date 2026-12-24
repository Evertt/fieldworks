import { ORIGIN } from "$app/env/private";
import { getRequestEvent } from "$app/server";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import * as v from "valibot";

import { currentDay } from "#lib/dates.ts";
import { createOrders } from "#lib/orders/server/index.ts";
import { email } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import {
	currentTenant,
	currentCustomer,
	idInTenant,
	inTenant,
	ofCustomer,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { withTenantRefs } from "#lib/server/db/columns.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { customer, order } from "#lib/server/db/schema.ts";
import { afterCommit } from "#lib/server/db/serialize.ts";
import { sendMail } from "#lib/server/mail/index.ts";
import { nextNumber } from "#lib/server/numbering.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { inServerZone } from "#lib/server/time-zone.ts";
import { applyQuotedMaterials, checkQuotedMaterials } from "#modules/materials/api/lines.server.ts";
import { material } from "#modules/materials/api/tables.server.ts";

import type { draft, decision } from "../fields.ts";
import { type Line, numbering, totals } from "../model.ts";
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

// An offer is company-wide. The linked work order can later be restricted to a site.
// Return only the document, never a site-restricted order id or number.
export async function customerOffers() {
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
		.where(await customerScope())
		.orderBy(desc(q.id));
	return rows.map((offer) => ({
		...offer,
		company: currentTenant().name,
		expired: expired(offer),
	}));
}

export async function offers(orderId?: number, number?: string) {
	const rows = await db
		.select({ offer: q, orderNumber: order.number, email: customer.email })
		.from(q)
		.innerJoin(...tenantJoin(customer, q.customerId))
		.leftJoin(...tenantJoin(order, q.orderId))
		.where(
			and(
				inTenant(q),
				number !== undefined ? eq(q.number, number) : undefined,
				orderId ? eq(q.orderId, orderId) : undefined,
			),
		)
		.orderBy(desc(q.id));
	return rows.map(({ offer, orderNumber, email }) => ({
		...offer,
		/** Where the customer gets it. */
		email,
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
export async function list() {
	const rows = await db
		.select({
			id: q.id,
			number: q.number,
			title: q.title,
			state: q.state,
			expires: q.expires,
			lines: q.lines,
			selected: q.selected,
			discount: q.discount,
			customer: { name: customer.name, code: customer.code },
		})
		.from(q)
		.innerJoin(...tenantJoin(customer, q.customerId))
		.where(and(inTenant(q), ne(q.state, "replaced")));
	const items = rows.flatMap(({ lines, selected, discount, state, ...row }) =>
		state === "replaced"
			? []
			: [
					{
						...row,
						state: state === "sent" && expired(row) ? ("expired" as const) : state,
						total: totals(lines, discount, selected).total,
					},
				],
	);
	return { items };
}
async function find(tx: Transaction, id: number) {
	return orNotFound(await tx.select().from(q).where(idInTenant(q, id)), missing());
}

export function save({
	previous,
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

export async function publish(id: number) {
	let delivered = true;
	await db.transaction(async (tx) => {
		const row = await find(tx, id);
		if (expired(row) || !(row.state === "draft" || row.state === "sent")) throw close();
		await checkQuotedMaterials(tx, parts(row.lines));
		const [client] = await tx
			.select({ address: customer.email })
			.from(customer)
			.where(idInTenant(customer, row.customerId));
		const address = v.safeParse(email(), client.address);
		if (!address.success) throw new Refused(m.validation_email_invalid());
		const link = new URL("/quotations/portal#offer-" + id, ORIGIN || getRequestEvent().url.origin);
		const mail = {
			to: address.output,
			subject: m.quotations_offer() + " " + row.number,
			text: m.quotations_mail() + "\n\n" + link.href,
		};
		await tx.update(q).set({ state: "sent" }).where(idInTenant(q, id));
		await recordActivity(tx, {
			action: row.state === "sent" ? "resent" : "sent",
			subject: subject(row),
		});
		afterCommit(async () => {
			try {
				await sendMail(mail);
			} catch (error) {
				delivered = false;
				console.error(error);
			}
		});
	});
	return delivered;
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
