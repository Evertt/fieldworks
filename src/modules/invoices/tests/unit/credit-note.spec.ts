import fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";

import { formatCode, sequenceStart } from "#lib/numbering.ts";
import {
	canCredit,
	type CreditableLine,
	creditLines,
	creditNoteStates,
	creditTotals,
	holdsCredit,
	isIssued,
	isMadeElsewhere,
	leftOf,
	remainingOf,
	settlementOf,
	typedCreditLine,
} from "#modules/invoices/credit-note.ts";
import { invoiceTotals } from "#modules/invoices/invoice.ts";
import { creditNoteNumberFormat, invoiceStatuses } from "#modules/invoices/model.ts";

const line = (
	id: number,
	amount: number,
	fields: Partial<CreditableLine> = {},
): CreditableLine => ({
	id,
	description: `Line ${id}`,
	detail: null,
	quantity: 1,
	unitPrice: amount,
	amount,
	orderId: null,
	source: null,
	credited: 0,
	...fields,
});

/** An order's price (two parts at €60), a contract's discount of €30 and a fee of €50. */
const lines = [
	line(1, 12_000, { quantity: 2, unitPrice: 6000, orderId: 7 }),
	line(2, -3000, { orderId: 7 }),
	line(3, 5000, { source: "contracts:1:2026-10-01" }),
];
const subtotal = lines.reduce((sum, each) => sum + each.amount, 0);
/** What's left of the invoice to credit: its subtotal less the earlier credits. */
const leftOfInvoice = (all: CreditableLine[]) => all.reduce((sum, each) => sum + leftOf(each), 0);
const all = (of: CreditableLine[]) =>
	of.map((each) => ({ lineId: each.id, amount: Math.abs(leftOf(each)) }));

describe("crediting an invoice", () => {
	test("in full mirrors its lines, discount and all, and credits its subtotal", () => {
		const made = creditLines(lines, all(lines), subtotal);
		if (!("lines" in made)) throw new Error("refused");
		expect(made.lines).toEqual([
			expect.objectContaining({
				quantity: 2,
				unitPrice: -6000,
				amount: -12_000,
				invoiceLineId: 1,
				orderId: 7,
			}),
			expect.objectContaining({
				quantity: 1,
				unitPrice: 3000,
				amount: 3000,
				invoiceLineId: 2,
				orderId: 7,
			}),
			expect.objectContaining({
				amount: -5000,
				invoiceLineId: 3,
				source: "contracts:1:2026-10-01",
			}),
		]);
		const credited = made.lines.reduce((sum, each) => sum + each.amount, 0);
		expect(credited).toBe(-subtotal);
		// At the invoice's rate, its VAT and total are the invoice's, negative.
		const invoice = invoiceTotals(lines, 21);
		expect(creditTotals(credited, 21)).toEqual({
			subtotal: -invoice.subtotal,
			vat: -invoice.vat,
			total: -invoice.total,
		});
	});

	test("in part credits an amount of a line, as one item", () => {
		const made = creditLines(lines, [{ lineId: 1, amount: 2500 }], subtotal);
		expect(made).toEqual({
			lines: [
				{
					description: "Line 1",
					detail: null,
					quantity: 1,
					unitPrice: -2500,
					amount: -2500,
					invoiceLineId: 1,
					orderId: 7,
					source: null,
				},
			],
		});
	});

	test("the rest of a line credited in part is an amount, not its quantity", () => {
		const credited = [line(1, 12_000, { quantity: 2, unitPrice: 6000, credited: -10_000 })];
		expect(creditLines(credited, [{ lineId: 1, amount: 2000 }], 2000)).toMatchObject({
			lines: [{ quantity: 1, unitPrice: -2000, amount: -2000 }],
		});
	});

	test("leaves out lines it credits nothing of", () => {
		const made = creditLines(
			lines,
			[
				{ lineId: 1, amount: 0 },
				{ lineId: 3, amount: 1000 },
			],
			subtotal,
		);
		expect("lines" in made && made.lines.map((each) => each.invoiceLineId)).toEqual([3]);
	});

	const cents = fc.integer({ min: 1, max: 1_000_000 });

	test("a partially credited line allows its balance and rejects one cent more", () => {
		fc.assert(
			fc.property(cents, cents, (prior, left) => {
				// A second line leaves room on the invoice for the extra cent.
				const items = [line(1, prior + left, { credited: -prior }), ...lines.slice(1)];
				const request = (amount: number) =>
					creditLines(items, [{ lineId: 1, amount }], leftOfInvoice(items));
				expect(request(left + 1)).toEqual({
					problems: [{ kind: "more_than_left", lineId: 1, description: "Line 1", left }],
				});
				expect(request(left)).toMatchObject({
					lines: [{ quantity: 1, unitPrice: -left, amount: -left }],
				});
			}),
			{ examples: [[10_000, 2000]] },
		);
	});

	test("a discount caps the credit even when the line itself has room", () => {
		fc.assert(
			fc.property(cents, cents, cents, (prior, left, discount) => {
				const items = [line(1, prior + left + discount, { credited: -prior }), line(2, -discount)];
				const request = (amount: number) => creditLines(items, [{ lineId: 1, amount }], left);
				expect(request(left)).toMatchObject({ lines: [{ amount: -left }] });
				expect(request(left + 1)).toEqual({ problems: [{ kind: "more_than_invoice", left }] });
			}),
		);
	});

	test("never more than is left of the invoice, discounts taken into account", () => {
		// The order's price without taking its discount back: more than the invoice's €140.
		const tooMuch = creditLines(
			lines,
			[
				{ lineId: 1, amount: 12_000 },
				{ lineId: 3, amount: 5000 },
			],
			subtotal,
		);
		expect(tooMuch).toEqual({ problems: [{ kind: "more_than_invoice", left: subtotal }] });
		// After an earlier credit note of €100, only €40 is left.
		expect(creditLines(lines, [{ lineId: 1, amount: 5000 }], subtotal - 10_000)).toEqual({
			problems: [{ kind: "more_than_invoice", left: 4000 }],
		});
	});

	test("refuses a line that isn't the invoice's, a negative amount, or crediting nothing", () => {
		expect(creditLines(lines, [{ lineId: 99, amount: 100 }], subtotal)).toEqual({
			problems: [{ kind: "unknown_line", lineId: 99 }],
		});
		expect(creditLines(lines, [{ lineId: 1, amount: -100 }], subtotal)).toMatchObject({
			problems: [{ kind: "more_than_left" }],
		});
		expect(creditLines(lines, [], subtotal)).toEqual({ problems: [{ kind: "nothing" }] });
		// Credit and discount taken back in equal parts leave nothing to credit.
		const even = [
			{ lineId: 1, amount: 3000 },
			{ lineId: 2, amount: 3000 },
		];
		expect(creditLines(lines, even, subtotal)).toEqual({ problems: [{ kind: "nothing" }] });
		// Taking the discount back alone would charge the customer more.
		expect(creditLines(lines, [{ lineId: 2, amount: 3000 }], subtotal)).toEqual({
			problems: [{ kind: "nothing" }],
		});
	});
});

describe("a standalone credit note's line", () => {
	test("credits what's typed in, as a negative price", () => {
		expect(
			typedCreditLine({ description: "Goodwill", quantity: 2, unitPrice: 2550, source: "x:1" }),
		).toEqual({
			description: "Goodwill",
			detail: null,
			quantity: 2,
			unitPrice: -2550,
			amount: -5100,
			invoiceLineId: null,
			orderId: null,
			source: "x:1",
		});
	});
});

describe("a credit note another module made", () => {
	test("is a standalone one with a line that refers to that module's record", () => {
		const typed = { source: null };
		const theirs = { source: "partner-programme:bonus:12" };
		expect(isMadeElsewhere({ invoiceId: null, lines: [theirs] })).toBe(true);
		expect(isMadeElsewhere({ invoiceId: null, lines: [typed, theirs] })).toBe(true);
		expect(isMadeElsewhere({ invoiceId: null, lines: [typed] })).toBe(false);
		expect(isMadeElsewhere({ invoiceId: null, lines: [] })).toBe(false);
		// One against an invoice keeps its lines' references (a contract's fee): it's the office's.
		expect(isMadeElsewhere({ invoiceId: 7, lines: [theirs] })).toBe(false);
	});
});

describe("what's left to pay", () => {
	const invoice = invoiceTotals(lines, 21);

	test("is the invoice's total less its issued credit notes'", () => {
		const credit = creditTotals(-2500, 21);
		expect(remainingOf(invoice, [credit], "sent")).toBe(invoice.total + credit.total);
		expect(remainingOf(invoice, [], "sent")).toBe(invoice.total);
		expect(remainingOf(invoice, [], "draft")).toBe(invoice.total);
	});

	test("is nothing once its subtotal is credited in full, whatever the rounding", () => {
		const parts = fc.array(fc.integer({ min: 1, max: 1_000_000 }), { minLength: 2, maxLength: 20 });
		fc.assert(
			fc.property(parts, fc.constantFrom(0, 9, 21), (amounts, rate) => {
				const original = invoiceTotals(
					amounts.map((amount) => ({ amount })),
					rate,
				);
				const credits = amounts.map((amount) => creditTotals(-amount, rate));
				expect(credits.reduce((sum, credit) => sum + credit.subtotal, 0)).toBe(-original.subtotal);
				expect(remainingOf(original, credits, "sent")).toBe(0);
			}),
			{
				examples: [
					[[4667, 4667, 4666], 21],
					[[2, 2], 21],
				],
			},
		);
	});

	test("is nothing of a paid or void invoice, whatever its credit notes", () => {
		// A credit note against a paid invoice is refunded: that's the credit note's to settle.
		const credit = creditTotals(-2500, 21);
		expect(remainingOf(invoice, [credit], "paid")).toBe(0);
		expect(remainingOf(invoice, [], "paid")).toBe(0);
		expect(remainingOf(invoice, [], "void")).toBe(0);
	});
});

describe("statuses", () => {
	test("a credit note shows its status, an invoice's, without overdue", () => {
		expect([...creditNoteStates]).toEqual([...invoiceStatuses]);
	});

	test("a sent one is offset against a sent invoice, else refunded; any other is settled", () => {
		expect(settlementOf("sent", "sent")).toBe("offset");
		expect(settlementOf("sent", "paid")).toBe("refund");
		expect(settlementOf("sent", null)).toBe("refund");
		for (const status of ["draft", "paid", "void"] as const) {
			expect(settlementOf(status, "sent")).toBeNull();
			expect(settlementOf(status, null)).toBeNull();
		}
	});

	test("only sent or paid invoices can be credited", () => {
		expect(
			["draft", "sent", "paid", "void"].filter((status) => canCredit(status as never)),
		).toEqual(["sent", "paid"]);
	});

	test("a credit note holds credit unless void, and counts against what's owed once issued", () => {
		const statuses = ["draft", "sent", "paid", "void"] as const;
		expect(statuses.filter(holdsCredit)).toEqual(["draft", "sent", "paid"]);
		expect(statuses.filter(isIssued)).toEqual(["sent", "paid"]);
	});
});

describe("numbers", () => {
	test("are a series of their own, with the year", () => {
		expect(formatCode(creditNoteNumberFormat, 1, 2026)).toBe("CN-2026-0001");
		expect(formatCode(creditNoteNumberFormat, 12_345, 2027)).toBe("CN-2027-12345");
		// Where `nextNumber()` reads the sequence: after `CN-2026-`.
		expect("CN-2026-0042".slice(sequenceStart(creditNoteNumberFormat) - 1)).toBe("0042");
	});
});
