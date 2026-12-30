/**
 * Reading invoices and credit notes: one of either by number (its page and its PDF) or by id (in the
 * transaction that changes it), all of them for the lists, what's credited of an invoice, and how
 * each shows in the activity log. Nothing here changes one, so every file that does can import it:
 * `./invoices.ts`, `./credit-notes.ts`, `./documents.ts` and `./settlement.ts`.
 */
import { and, asc, count, desc, eq, isNotNull, ne, type SQL, sql } from "drizzle-orm";

import { currentDay } from "#lib/dates.ts";
import type { Subject } from "#lib/server/activity/index.ts";
import { idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";

import { creditTotals, holdsCredit, isIssued, remainingOf, settlementOf } from "../credit-note.ts";
import { invoiceState, invoiceTotals } from "../invoice.ts";
import type { InvoiceStatus } from "../model.ts";
import { creditNote, creditNoteLine, invoice, invoiceLine } from "./schema.ts";

// --- In the activity log -----------------------------------------------------------------------

/** How an invoice shows in the activity log. */
export const invoiceSubject = (found: { id: number; number: string }): Subject => ({
	type: "invoice",
	id: found.id,
	label: found.number,
});

/** How a credit note shows in the activity log. */
export const creditNoteSubject = (found: { id: number; number: string }): Subject => ({
	type: "credit_note",
	id: found.id,
	label: found.number,
});

/** The parent a credit note's entries also show on: its invoice's card. */
export const creditParent = (found: { invoice: { id: number; number: string } | null }) =>
	found.invoice ? invoiceSubject(found.invoice) : undefined;

// --- Invoices -----------------------------------------------------------------------------------

/** One of the tenant's invoices with its customer, lines and totals, or a 404. */
export async function loadInvoice(number: string, today = currentDay()) {
	const found = orNotFound(
		await db.query.invoice.findFirst({
			where: and(eq(invoice.number, number), inTenant(invoice)),
			with: {
				customer: true,
				lines: {
					orderBy: (line, { asc }) => asc(line.id),
					with: { order: { columns: { number: true, status: true } } },
				},
			},
		}),
		m.invoices_number_not_found({ number }),
	);
	const totals = invoiceTotals(found.lines, found.vatRate);
	const credits = await creditsOf(db, [found.id]);
	return {
		invoice: { ...found, state: invoiceState(found, today) },
		totals,
		/** Its credit notes, oldest first, and what's left of it to pay and to credit. */
		credits: {
			notes: credits.map(({ id, number, status, issuedOn, settledOn, totals }) => ({
				id,
				number,
				status,
				issuedOn,
				settledOn,
				total: totals.total,
			})),
			...creditSummary(totals, credits, found.status),
		},
	};
}

/** The tenant's invoice by id (e.g. from a form), with its lines' orders; or a 404. */
export async function invoiceById(tx: Transaction, id: number) {
	return orNotFound(
		await tx.query.invoice.findFirst({
			where: idInTenant(invoice, id),
			with: {
				lines: {
					columns: { id: true, orderId: true, amount: true, keptTotal: true },
					orderBy: (line, { asc }) => asc(line.id),
				},
			},
		}),
		m.invoices_not_found(),
	);
}

/**
 * The tenant's invoices (those `where` keeps, all when left out) with their customer, line count,
 * totals and state, and what their issued credit notes took off (negative) and left to pay;
 * latest first. The list and the dashboard's receivables share it.
 */
export async function invoiceSummaries(where?: SQL) {
	const lines = db
		.select({
			invoiceId: invoiceLine.invoiceId,
			count: count().as("line_count"),
			subtotal: sql<number>`sum(${invoiceLine.amount})`.as("subtotal"),
		})
		.from(invoiceLine)
		.where(inTenant(invoiceLine))
		.groupBy(invoiceLine.invoiceId)
		.as("lines");
	const rows = await db
		.select({
			id: invoice.id,
			number: invoice.number,
			status: invoice.status,
			issuedOn: invoice.issuedOn,
			dueOn: invoice.dueOn,
			paidOn: invoice.paidOn,
			vatRate: invoice.vatRate,
			createdAt: invoice.createdAt,
			customer: { id: customer.id, code: customer.code, name: customer.name },
			lineCount: sql<number>`coalesce(${lines.count}, 0)`,
			subtotal: sql<number>`coalesce(${lines.subtotal}, 0)`,
		})
		.from(invoice)
		.innerJoin(...tenantJoin(customer, invoice.customerId))
		.leftJoin(lines, eq(lines.invoiceId, invoice.id))
		.where(and(inTenant(invoice), where))
		.orderBy(desc(invoice.id));
	const today = currentDay();
	const credits = await creditsByInvoice();
	return rows.map(({ subtotal, ...row }) => {
		const totals = invoiceTotals([{ amount: subtotal }], row.vatRate);
		const { credited, remaining } = creditSummary(totals, credits.get(row.id) ?? [], row.status);
		return { ...row, state: invoiceState(row, today), ...totals, credited, remaining };
	});
}

// --- Credit notes -------------------------------------------------------------------------------

/** One of the tenant's credit notes with its customer, invoice, lines and totals, or a 404. */
export async function loadCreditNote(number: string) {
	const found = orNotFound(
		await db.query.creditNote.findFirst({
			where: and(eq(creditNote.number, number), inTenant(creditNote)),
			with: {
				customer: true,
				invoice: { columns: { id: true, number: true, status: true, issuedOn: true } },
				lines: {
					orderBy: (line, { asc }) => asc(line.id),
					with: { order: { columns: { number: true } } },
				},
			},
		}),
		m.invoices_credit_number_not_found({ number }),
	);
	return { creditNote: found, totals: invoiceTotals(found.lines, found.vatRate) };
}

/**
 * The tenant's credit notes with their customer, invoice, totals and how a sent one is still to be
 * settled (`settlementOf()`), latest first.
 */
export async function listCreditNotes() {
	const lines = db
		.select({
			creditNoteId: creditNoteLine.creditNoteId,
			subtotal: sql<number>`sum(${creditNoteLine.amount})`.as("subtotal"),
		})
		.from(creditNoteLine)
		.where(inTenant(creditNoteLine))
		.groupBy(creditNoteLine.creditNoteId)
		.as("lines");
	const rows = await db
		.select({
			id: creditNote.id,
			number: creditNote.number,
			status: creditNote.status,
			reason: creditNote.reason,
			issuedOn: creditNote.issuedOn,
			settledOn: creditNote.settledOn,
			vatRate: creditNote.vatRate,
			createdAt: creditNote.createdAt,
			customer: { id: customer.id, code: customer.code, name: customer.name },
			invoice: sql<string | null>`${invoice.number}`,
			invoiceStatus: sql<InvoiceStatus | null>`${invoice.status}`,
			subtotal: sql<number>`coalesce(${lines.subtotal}, 0)`,
		})
		.from(creditNote)
		.innerJoin(...tenantJoin(customer, creditNote.customerId))
		.leftJoin(...tenantJoin(invoice, creditNote.invoiceId))
		.leftJoin(lines, eq(lines.creditNoteId, creditNote.id))
		.where(inTenant(creditNote))
		.orderBy(desc(creditNote.id));
	return rows.map(({ subtotal, invoiceStatus, ...row }) => ({
		...row,
		settlement: settlementOf(row.status, invoiceStatus),
		...creditTotals(subtotal, row.vatRate),
	}));
}

/** The tenant's credit note by id (e.g. from a form), with its lines; or a 404. */
export async function creditNoteById(tx: Transaction, id: number) {
	return orNotFound(
		await tx.query.creditNote.findFirst({
			where: idInTenant(creditNote, id),
			with: {
				lines: { columns: { id: true, amount: true, source: true } },
				invoice: { columns: { id: true, number: true, status: true, vatRate: true } },
			},
		}),
		m.invoices_credit_not_found(),
	);
}

// --- What's credited of an invoice --------------------------------------------------------------

/** The invoice's lines, each with what the credit notes that hold credit took off it, in order. */
export async function creditableLines(tx: Transaction | typeof db, invoiceId: number) {
	const credited = tx
		.select({
			lineId: creditNoteLine.invoiceLineId,
			credited: sql<number>`sum(${creditNoteLine.amount})`.as("credited"),
		})
		.from(creditNoteLine)
		.innerJoin(...tenantJoin(creditNote, creditNoteLine.creditNoteId))
		.where(
			and(
				inTenant(creditNoteLine),
				eq(creditNote.invoiceId, invoiceId),
				ne(creditNote.status, "void"),
			),
		)
		.groupBy(creditNoteLine.invoiceLineId)
		.as("credited");
	return tx
		.select({
			id: invoiceLine.id,
			description: invoiceLine.description,
			detail: invoiceLine.detail,
			quantity: invoiceLine.quantity,
			unitPrice: invoiceLine.unitPrice,
			amount: invoiceLine.amount,
			orderId: invoiceLine.orderId,
			source: invoiceLine.source,
			credited: sql<number>`coalesce(${credited.credited}, 0)`,
		})
		.from(invoiceLine)
		.leftJoin(credited, eq(credited.lineId, invoiceLine.id))
		.where(and(inTenant(invoiceLine), eq(invoiceLine.invoiceId, invoiceId)))
		.orderBy(asc(invoiceLine.id));
}

/**
 * The tenant's credit notes against `invoiceIds` (all of its invoices when left out), with their
 * totals, oldest first.
 */
export async function creditsOf(tx: Transaction | typeof db, invoiceIds?: readonly number[]) {
	if (invoiceIds && !invoiceIds.length) return [];
	const rows = await tx
		.select({
			id: creditNote.id,
			number: creditNote.number,
			status: creditNote.status,
			invoiceId: creditNote.invoiceId,
			vatRate: creditNote.vatRate,
			issuedOn: creditNote.issuedOn,
			settledOn: creditNote.settledOn,
			subtotal: sql<number>`coalesce(sum(${creditNoteLine.amount}), 0)`,
		})
		.from(creditNote)
		.leftJoin(
			creditNoteLine,
			and(eq(creditNoteLine.creditNoteId, creditNote.id), inTenant(creditNoteLine)),
		)
		.where(
			and(
				inTenant(creditNote),
				isNotNull(creditNote.invoiceId),
				invoiceIds ? inList(creditNote.invoiceId, [...invoiceIds]) : undefined,
			),
		)
		.groupBy(creditNote.id)
		.orderBy(asc(creditNote.id));
	return rows.map(({ subtotal, ...row }) => ({
		...row,
		totals: creditTotals(subtotal, row.vatRate),
	}));
}

/** The tenant's credit notes against invoices, by invoice id. */
async function creditsByInvoice(tx: Transaction | typeof db = db) {
	const byInvoice = new Map<number, Awaited<ReturnType<typeof creditsOf>>>();
	for (const credit of await creditsOf(tx)) {
		const list = byInvoice.get(credit.invoiceId!) ?? [];
		list.push(credit);
		byInvoice.set(credit.invoiceId!, list);
	}
	return byInvoice;
}

/**
 * Of the credit notes of an invoice of `status`, what they credit and what's left of it to pay
 * (nothing once it's paid, see `remainingOf()`) and to credit.
 */
export function creditSummary(
	totals: { subtotal: number; vat: number; total: number },
	credits: { status: InvoiceStatus; totals: { subtotal: number; vat: number; total: number } }[],
	status: InvoiceStatus,
) {
	const issued = credits.filter((credit) => isIssued(credit.status)).map((credit) => credit.totals);
	const held = credits
		.filter((credit) => holdsCredit(credit.status))
		.reduce((sum, credit) => sum + credit.totals.subtotal, 0);
	return {
		/** The issued credit notes' totals together, negative (or zero). */
		credited: issued.reduce((sum, credit) => sum + credit.total, 0),
		/** What's left to pay, after the issued credit notes. */
		remaining: remainingOf(totals, issued, status),
		/** What's left of the subtotal to credit, after the credit notes that aren't void. */
		creditable: Math.max(0, totals.subtotal + held),
	};
}

/** A sent invoice's remaining amount, after its issued credit notes. */
export async function remainingOfInvoice(tx: Transaction | typeof db, invoiceId: number) {
	const found = orNotFound(
		await tx.query.invoice.findFirst({
			where: idInTenant(invoice, invoiceId),
			with: { lines: { columns: { amount: true } } },
		}),
		m.invoices_not_found(),
	);
	const credits = await creditsOf(tx, [found.id]);
	return {
		invoice: found,
		...creditSummary(invoiceTotals(found.lines, found.vatRate), credits, found.status),
	};
}
