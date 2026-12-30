/**
 * Changing credit notes: crediting an invoice (some or all of its lines), a standalone credit note
 * (typed in, or another module's through `../api/credit-notes.server.ts`), and settling and voiding
 * one. Reading them is in `./records.ts`, the rules are in `../credit-note.ts`, and issuing one, which
 * can pay its invoice, is in `./settlement.ts`.
 */
import { currentDay } from "#lib/dates.ts";
import { formatCents } from "#lib/i18n/index.ts";
import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { insertRows } from "#lib/server/db/parameters.ts";
import { customer } from "#lib/server/db/schema.ts";
import { nextNumber, type NumberTarget } from "#lib/server/numbering.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused, type Problem } from "#lib/server/refused.ts";

import {
	canCredit,
	type CreditChoice,
	creditLines,
	type CreditLineDraft,
	type CreditProblem,
	isMadeElsewhere,
	typedCreditLine,
} from "../credit-note.ts";
import { creditNoteNumberFormat } from "../model.ts";
import { changing, draftById } from "./documents.ts";
import { creditableLines, creditNoteSubject, creditParent, invoiceSubject } from "./records.ts";
import { creditNote, creditNoteLine, invoice } from "./schema.ts";
import { settingsOf } from "./settings.ts";

/** Where credit note numbers are kept, for `nextNumber()`. */
const creditNoteNumbers: NumberTarget = {
	format: creditNoteNumberFormat,
	table: creditNote,
	column: creditNote.number,
};

// --- Making them -------------------------------------------------------------------------------

/** Why a credit can't be made, as the form's messages. */
const problemMessage = (problem: CreditProblem): Problem => {
	switch (problem.kind) {
		case "unknown_line":
			return { path: ["lines"], message: m.invoices_credit_unknown_line() };
		case "more_than_left":
			return {
				path: ["lines"],
				message: m.invoices_credit_more_than_line({
					description: problem.description,
					amount: formatCents(problem.left),
				}),
			};
		case "nothing":
			return { path: ["lines"], message: m.invoices_credit_nothing() };
		case "more_than_invoice":
			return {
				path: ["lines"],
				message: m.invoices_credit_more_than_invoice({ amount: formatCents(problem.left) }),
			};
	}
};

/** Inserts a draft credit note with its lines, numbered, and logs it (on its invoice's card too). */
async function insertCreditNote(
	tx: Transaction,
	values: { customerId: number; invoiceId: number | null; vatRate: number; reason: string },
	lines: CreditLineDraft[],
	parent?: Subject,
) {
	const { organizationId } = currentTenant();
	const number = await nextNumber(tx, creditNoteNumbers);
	const [created] = await tx
		.insert(creditNote)
		.values({ ...values, organizationId, number, status: "draft" })
		.returning({ id: creditNote.id });
	await insertRows(
		tx,
		creditNoteLine,
		lines.map((line) => ({ ...line, organizationId, creditNoteId: created.id })),
	);
	const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
	await recordActivity(tx, {
		action: "created",
		subject: creditNoteSubject({ id: created.id, number }),
		parent,
		// In the language of whoever made it, like the lines.
		note: m.invoices_created_note({ count: lines.length, amount: formatCents(subtotal) }),
	});
	return { id: created.id, number };
}

/**
 * Makes a draft credit note against one of the tenant's sent or paid invoices, for the chosen
 * amounts of its lines (see `creditLines()`), at the invoice's VAT rate, with the next number.
 * Returns its number; refuses (`Refused`) what's wrong with the lines, on the form's `lines`; a 404
 * for an invoice that isn't the tenant's.
 */
export async function creditInvoice(input: {
	invoiceId: number;
	reason: string;
	lines: CreditChoice[];
}): Promise<{ id: number; number: string; invoice: { id: number; number: string } }> {
	return db.transaction(async (tx) => {
		const found = orNotFound(
			await tx.query.invoice.findFirst({ where: idInTenant(invoice, input.invoiceId) }),
			m.invoices_not_found(),
		);
		if (!canCredit(found.status))
			throw new Refused(m.invoices_credit_not_creditable({ number: found.number }));
		const lines = await creditableLines(tx, found.id);
		const left = lines.reduce((sum, line) => sum + line.amount + line.credited, 0);
		const made = creditLines(lines, input.lines, left);
		if ("problems" in made) throw new Refused(...made.problems.map(problemMessage));
		const created = await insertCreditNote(
			tx,
			{
				customerId: found.customerId,
				invoiceId: found.id,
				vatRate: found.vatRate,
				reason: input.reason,
			},
			made.lines,
			invoiceSubject(found),
		);
		return { ...created, invoice: { id: found.id, number: found.number } };
	});
}

/**
 * Makes a draft standalone credit note for one of the tenant's customers, in `tx`, with the next
 * number and the organization's VAT rate (fixed when it's issued). The lines must credit something.
 * A 404 for a customer that isn't the tenant's. The new credit note form and other modules (through
 * `../api/credit-notes.server.ts`) share it.
 */
export async function createStandalone(
	tx: Transaction,
	input: {
		customerId: number;
		reason: string;
		lines: CreditLineDraft[];
		parent?: Subject;
	},
) {
	orNotFound(
		await tx.query.customer.findFirst({
			columns: { id: true },
			where: idInTenant(customer, input.customerId),
		}),
		m.invoices_customer_not_found(),
	);
	if (input.lines.reduce((sum, line) => sum + line.amount, 0) >= 0)
		throw new Refused(m.invoices_credit_nothing());
	const settings = await settingsOf(tx);
	return insertCreditNote(
		tx,
		{
			customerId: input.customerId,
			invoiceId: null,
			vatRate: settings.vatRate,
			reason: input.reason,
		},
		input.lines,
		input.parent,
	);
}

/** Makes a draft standalone credit note for one of the tenant's customers with one line typed in. */
export async function createTypedCredit(input: {
	customerId: number;
	reason: string;
	description: string;
	amount: number;
}) {
	const owner = await db.query.customer.findFirst({
		columns: { id: true },
		where: idInTenant(customer, input.customerId),
	});
	if (!owner) throw new Refused({ path: ["customerId"], message: m.invoices_unknown_customer() });
	const line = typedCreditLine({
		description: input.description,
		quantity: 1,
		unitPrice: input.amount,
	});
	return db.transaction((tx) =>
		createStandalone(tx, { customerId: input.customerId, reason: input.reason, lines: [line] }),
	);
}

// --- Changing them -----------------------------------------------------------------------------

/** Voids a draft or a sent credit note: it keeps its number, and no longer credits anything. */
export async function voidCredit(id: number) {
	return db.transaction(async (tx) => {
		const found = await changing(tx, "creditNote", id, "void");
		await tx
			.update(creditNote)
			.set({ status: "void", voidedAt: Temporal.Now.instant() })
			.where(idInTenant(creditNote, found.id));
		await recordActivity(tx, {
			action: "voided",
			subject: creditNoteSubject(found),
			parent: creditParent(found),
		});
		return found;
	});
}

/**
 * Records that a sent credit note was settled today: refunded (a standalone one, or one against a
 * paid invoice). One against a sent invoice is settled with the invoice's payment instead.
 */
export async function settleCredit(id: number) {
	return db.transaction(async (tx) => {
		const found = await changing(tx, "creditNote", id, "paid");
		if (found.invoice?.status === "sent") {
			throw new Refused(m.invoices_credit_settled_with_invoice({ number: found.invoice.number }));
		}
		await tx
			.update(creditNote)
			.set({ status: "paid", settledOn: currentDay() })
			.where(idInTenant(creditNote, found.id));
		await recordActivity(tx, {
			action: "settled",
			subject: creditNoteSubject(found),
			parent: creditParent(found),
		});
		return found;
	});
}

/** Changes a draft's reason: not another module's, whose reason is that module's too. */
export async function updateReason(input: { id: number; reason: string }) {
	return db.transaction(async (tx) => {
		const draft = await draftById(tx, "creditNote", input.id);
		if (isMadeElsewhere(draft)) {
			throw new Refused(m.invoices_credit_reason_elsewhere({ number: draft.number }));
		}
		const after = { reason: input.reason };
		await tx.update(creditNote).set(after).where(idInTenant(creditNote, draft.id));
		await recordActivity(tx, {
			action: "updated",
			subject: creditNoteSubject(draft),
			parent: creditParent(draft),
			before: draft,
			after,
		});
		return draft;
	});
}
