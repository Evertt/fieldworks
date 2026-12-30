/**
 * Changing invoices: making a draft from what can be billed (see `./billable.ts`), changing it, and
 * issuing, paying and voiding it. Reading them is in `./records.ts`, the rules are in
 * `../invoice.ts`, and what credit notes do the same way is in `./documents.ts`.
 */
import { and, eq } from "drizzle-orm";

import { currentDay } from "#lib/dates.ts";
import { formatCents } from "#lib/i18n/index.ts";
import type { OrderStatus } from "#lib/models.ts";
import { can } from "#lib/orders/index.ts";
import { transitionOrder } from "#lib/orders/server/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import {
	currentTenant,
	idInTenant,
	idsInTenant,
	inTenant,
	requireMember,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { insertBatches, insertRows } from "#lib/server/db/parameters.ts";
import { customer, order } from "#lib/server/db/schema.ts";
import { nextNumber, type NumberTarget } from "#lib/server/numbering.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { holdsCredit } from "../credit-note.ts";
import { invoiceNumberFormat } from "../model.ts";
import { alreadyBilled, changedOrders, linesFor } from "./billable.ts";
import { changing, draftById, loggedLine, logLines } from "./documents.ts";
import { creditsOf, invoiceById, invoiceSubject } from "./records.ts";
import { invoice, invoiceLine } from "./schema.ts";
import { settingsOf } from "./settings.ts";
import { recordPayment } from "./settlement.ts";

/** Where invoice numbers are kept, for `nextNumber()`. */
const invoiceNumbers: NumberTarget = {
	format: invoiceNumberFormat,
	table: invoice,
	column: invoice.number,
};

/** The lines for a customer's chosen orders and items; refuses any that can't be billed. */
async function billableLines(customerId: number, chosen: { orderIds: number[]; items: string[] }) {
	const { lines, unknownOrders, openOrders, unknownItems } = await linesFor(
		customerId,
		chosen.orderIds,
		chosen.items,
	);
	if (unknownOrders.length) {
		throw new Refused({ path: ["orderIds"], message: m.invoices_only_billable_orders() });
	}
	if (openOrders.length) {
		throw new Refused({
			path: ["orderIds"],
			message: m.invoices_order_open(openOrders[0]),
		});
	}
	if (unknownItems.length) {
		throw new Refused({ path: ["items"], message: m.invoices_only_billable_items() });
	}
	return lines;
}

/**
 * Makes a draft invoice for one of the tenant's customers with the chosen completed orders and
 * other modules' items, all of which must be billable (see `linesFor`). It gets the tenant's next
 * number (see `nextNumber`), payment term and VAT rate. Returns its id and number; refuses
 * (`Refused`) what's wrong, on the form's field, and if another request billed some of it
 * meanwhile. The new invoice form and the orders list's "Create invoice" share it.
 */
export async function createDraft(input: {
	customerId: number;
	orderIds: number[];
	items: string[];
}): Promise<{ id: number; number: string }> {
	const { organizationId } = requireMember();
	const owner = await db.query.customer.findFirst({
		columns: { id: true },
		where: idInTenant(customer, input.customerId),
	});
	if (!owner) throw new Refused({ path: ["customerId"], message: m.invoices_unknown_customer() });

	const lines = await billableLines(input.customerId, input);
	if (!lines.length) throw new Refused(m.invoices_choose_something());

	const settings = await settingsOf();
	return db.transaction(async (tx) => {
		if ((await alreadyBilled(tx, lines)).length) throw new Refused(m.invoices_billed_meanwhile());
		const number = await nextNumber(tx, invoiceNumbers);
		const [created] = await tx
			.insert(invoice)
			.values({
				organizationId,
				number,
				customerId: input.customerId,
				status: "draft",
				paymentTermDays: settings.paymentTermDays,
				vatRate: settings.vatRate,
			})
			.returning({ id: invoice.id });
		await insertRows(
			tx,
			invoiceLine,
			lines.map((line) => ({ ...line, organizationId, invoiceId: created.id })),
		);
		const total = lines.reduce((sum, line) => sum + line.amount, 0);
		await recordActivity(tx, {
			action: "created",
			subject: { type: "invoice", id: created.id, label: number },
			// In the language of whoever made it, like the lines.
			note: m.invoices_created_note({ count: lines.length, amount: formatCents(total) }),
		});
		return { id: created.id, number };
	});
}

// --- Changing a draft --------------------------------------------------------------------------

/** Adds more of the customer's orders and items to a draft. Answers the draft. */
export async function addToDraft(input: { id: number; orderIds: number[]; items: string[] }) {
	const { organizationId } = currentTenant();
	const found = orNotFound(
		await db.query.invoice.findFirst({
			columns: { customerId: true },
			where: idInTenant(invoice, input.id),
		}),
		m.invoices_not_found(),
	);
	const lines = await billableLines(found.customerId, input);
	if (!lines.length) throw new Refused(m.invoices_choose_to_add());
	return db.transaction(async (tx) => {
		const draft = await draftById(tx, "invoice", input.id);
		if ((await alreadyBilled(tx, lines)).length) throw new Refused(m.invoices_billed_meanwhile());
		const rows = lines.map((line) => ({ ...line, organizationId, invoiceId: draft.id }));
		const added = [];
		for (const batch of insertBatches(invoiceLine, rows)) {
			added.push(
				...(await tx.insert(invoiceLine).values(batch).returning(loggedLine(invoiceLine))),
			);
		}
		await logLines(tx, "invoice", draft, "created", added);
		return draft;
	});
}

/**
 * Refuses a draft with an order that is another customer's by now. The order form doesn't move one
 * on a draft (`keepsCustomer()`), but could before.
 */
function refuseMoved(
	orders: readonly { number: string; customerId: number }[],
	draft: { customerId: number },
) {
	const moved = orders.find((each) => each.customerId !== draft.customerId);
	if (moved) throw new Refused(m.invoices_order_moved({ number: moved.number }));
}

/** A draft's changed orders (`changedOrders()`); refuses one that is another customer's by now. */
async function ownChangedOrders(draft: Awaited<ReturnType<typeof invoiceById>>) {
	const changed = await changedOrders(draft.lines);
	refuseMoved(changed, draft);
	return changed;
}

/**
 * Keeps the amounts of a draft's changed orders. `seen` is what whoever keeps them saw of each:
 * refused if any of it is something else meanwhile. Answers the draft.
 */
export async function keepAmounts(
	id: number,
	seen: readonly { id: number; billed: number; total: number }[],
) {
	return db.transaction(async (tx) => {
		const draft = await draftById(tx, "invoice", id);
		const changed = await ownChangedOrders(draft);
		const shown = new Map(seen.map((each) => [each.id, each]));
		const asShown = changed.every(({ id, billed, total }) => {
			const each = shown.get(id);
			return each?.billed === billed && each.total === total;
		});
		if (!asShown || shown.size !== changed.length)
			throw new Refused(m.invoices_changed_meanwhile());
		for (const each of changed) {
			await tx
				.update(invoiceLine)
				.set({ keptTotal: each.total })
				.where(
					and(
						inTenant(invoiceLine),
						eq(invoiceLine.invoiceId, draft.id),
						eq(invoiceLine.orderId, each.id),
					),
				);
			const [kept, now] = [formatCents(each.billed), formatCents(each.total)];
			await recordActivity(tx, {
				action: "updated",
				subject: invoiceSubject(draft),
				note: `${each.number}: ${m.invoices_amount_kept({ kept, now })}`,
			});
		}
		return draft;
	});
}

/**
 * Gives the orders on a draft that cost something else now (`changedOrders()`) their lines of now;
 * its other lines stay as they are. Refuses one whose price isn't known, or that is another
 * customer's by now. Answers the draft.
 */
export async function updateAmounts(id: number) {
	const { organizationId } = currentTenant();
	return db.transaction(async (tx) => {
		const draft = await draftById(tx, "invoice", id);
		// Priced inside the transaction, so nothing changes in between.
		for (const { number, billed, total, ...now } of await ownChangedOrders(draft)) {
			if (now.open) throw new Refused(m.invoices_order_open({ number, why: now.open }));

			// Its price keeps its row, and so its place; an adjustment it gets comes last.
			const before = draft.lines.filter((line) => line.orderId === now.id);
			const added = now.lines.slice(before.length);
			for (const [i, line] of before.entries()) {
				const where = idInTenant(invoiceLine, line.id);
				if (i < now.lines.length)
					await tx
						.update(invoiceLine)
						.set({ ...now.lines[i], keptTotal: null })
						.where(where);
				else await tx.delete(invoiceLine).where(where);
			}
			await insertRows(
				tx,
				invoiceLine,
				added.map((line) => ({ ...line, organizationId, invoiceId: draft.id })),
			);
			const [from, to] = [formatCents(billed), formatCents(total)];
			await recordActivity(tx, {
				action: "updated",
				subject: invoiceSubject(draft),
				// In the language of whoever did it, like the lines.
				note: `${number}: ${m.invoices_amount_change({ from, to })}`,
			});
		}
		return draft;
	});
}

/** Changes a draft's payment term and notes. Answers the draft. */
export async function updateTerms(input: {
	id: number;
	paymentTermDays: number;
	notes: string | null;
}) {
	return db.transaction(async (tx) => {
		const draft = await draftById(tx, "invoice", input.id);
		const terms = { paymentTermDays: input.paymentTermDays, notes: input.notes };
		await tx.update(invoice).set(terms).where(idInTenant(invoice, draft.id));
		const subject = invoiceSubject(draft);
		await recordActivity(tx, { action: "updated", subject, before: draft, after: terms });
		return draft;
	});
}

// --- Changing its status -----------------------------------------------------------------------

/** What an invoice's orders say about their change of status. */
const invoiceNote = (found: { number: string }) =>
	m.invoices_invoice_number({ number: found.number });

const orderIdsOf = (found: { lines: { orderId: number | null }[] }) => [
	...new Set(found.lines.flatMap((line) => (line.orderId ? [line.orderId] : []))),
];

/** Refuses to issue while orders on the invoice aren't completed any more, naming them. */
function refuseNotCompleted(orders: readonly { number: string; status: OrderStatus }[]) {
	const undone = orders.filter((each) => !can("invoice", each.status)).map((each) => each.number);
	if (undone.length) {
		throw new Refused(
			m.invoices_orders_not_completed({ count: undone.length, orders: undone.join(", ") }),
		);
	}
}

/** Refuses to issue while orders cost something else than the invoice's `lines` bill, naming them. */
async function refuseChangedAmounts(lines: Awaited<ReturnType<typeof invoiceById>>["lines"]) {
	const changed = await changedOrders(lines);
	if (changed.length) {
		throw new Refused(
			m.invoices_orders_changed({
				count: changed.length,
				orders: changed.map((each) => each.number).join(", "),
			}),
		);
	}
}

/** The orders a draft bills, once they may all be invoiced with it; refuses them otherwise. */
async function ordersToInvoice(tx: Transaction, draft: Awaited<ReturnType<typeof invoiceById>>) {
	const orderIds = orderIdsOf(draft);
	if (!orderIds.length) return [];
	const orders = await tx
		.select({
			id: order.id,
			number: order.number,
			status: order.status,
			customerId: order.customerId,
		})
		.from(order)
		.where(idsInTenant(order, orderIds));
	refuseMoved(orders, draft);
	refuseNotCompleted(orders);
	await refuseChangedAmounts(draft.lines);
	return orders;
}

/**
 * Issues (sends) a draft: it gets today's date, its due date and the tenant's current VAT rate,
 * and its orders become invoiced. Its lines keep the amounts they have, so it's refused while an
 * order on it costs something else by now (`updateAmounts()`, `keepAmounts()`), or is another
 * customer's. Answers it.
 */
export async function issueInvoice(id: number) {
	const settings = await settingsOf();
	return db.transaction(async (tx) => {
		const found = await changing(tx, "invoice", id, "sent");
		if (!found.lines.length) throw new Refused(m.invoices_add_before_issuing());

		// Checked and priced inside the transaction, so nothing changes before they're invoiced.
		const orders = await ordersToInvoice(tx, found);
		if (orders.length) {
			await transitionOrder(tx, { verb: "invoice", orders, note: invoiceNote(found) });
		}

		// Today, the user's.
		const issuedOn = currentDay();
		const issued = {
			status: "sent" as const,
			issuedOn,
			dueOn: issuedOn.add({ days: found.paymentTermDays }),
			vatRate: settings.vatRate,
		};
		await tx.update(invoice).set(issued).where(idInTenant(invoice, found.id));
		// The status follows from the verb.
		const subject = invoiceSubject(found);
		const ignore = ["status", "issuedOn"];
		await recordActivity(tx, { action: "issued", subject, before: found, after: issued, ignore });
		return found;
	});
}

/**
 * Records that one of the tenant's sent invoices was paid, today, settling its sent credit notes
 * (`recordPayment()`); refuses any other. Answers it, with the credit notes it settled. The
 * invoice's page and the list's bulk action share it.
 */
export function payInvoice(id: number) {
	return db.transaction(async (tx) => {
		const found = await changing(tx, "invoice", id, "paid");
		const settled = await recordPayment(tx, found, currentDay());
		return { ...found, settled };
	});
}

/**
 * Voids a draft or a sent invoice. It keeps its number and lines, but no longer bills them: its
 * orders go back to completed and its items can be billed again. Answers it.
 */
export async function voidInvoice(id: number) {
	return db.transaction(async (tx) => {
		const found = await changing(tx, "invoice", id, "void");
		const credits = (await creditsOf(tx, [found.id])).filter((each) => holdsCredit(each.status));
		if (credits.length) {
			throw new Refused(
				m.invoices_void_has_credit_notes({
					number: found.number,
					credits: credits.map((each) => each.number).join(", "),
				}),
			);
		}
		const orderIds = orderIdsOf(found);
		if (found.status === "sent" && orderIds.length) {
			// Only those still invoiced go back.
			const invoiced = await tx
				.select({ id: order.id, number: order.number, status: order.status })
				.from(order)
				.where(and(idsInTenant(order, orderIds), eq(order.status, "invoiced")));
			await transitionOrder(tx, { verb: "uninvoice", orders: invoiced, note: invoiceNote(found) });
		}
		await tx
			.update(invoice)
			.set({ status: "void", voidedAt: Temporal.Now.instant() })
			.where(idInTenant(invoice, found.id));
		await recordActivity(tx, { action: "voided", subject: invoiceSubject(found) });
		return found;
	});
}
