import fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";

import {
	canChange,
	invoiceState,
	invoiceTotals,
	isEditable,
	isOverdue,
	itemLine,
	lineAmount,
	orderLines,
	roundCents,
	vatOf,
} from "#modules/invoices/invoice.ts";
import { invoiceStatuses } from "#modules/invoices/model.ts";
import { day } from "#unit/temporal-support.ts";

describe("amounts", () => {
	test("round to the cent, halves away from zero", () => {
		expect(roundCents(2.5)).toBe(3);
		expect(roundCents(-2.5)).toBe(-3);
		expect(roundCents(2.49)).toBe(2);
		expect(Object.is(roundCents(-0.4), 0)).toBe(true);
	});

	test("VAT is the subtotal times the rate, rounded once", () => {
		expect(vatOf(10_000, 21)).toBe(2100);
		expect(vatOf(1050, 21)).toBe(221); // 220.5
		expect(vatOf(1049, 21)).toBe(220); // 220.29
		expect(vatOf(999, 9)).toBe(90); // 89.91
		expect(vatOf(-1050, 21)).toBe(-221);
		expect(vatOf(12_345, 0)).toBe(0);
	});

	test("totals add the lines up, then the VAT on their sum", () => {
		// Per line, the VAT would be 2 × 0.21 = 0.42 → 0 + 0 cents; on the sum, 0.42 → 0 too, but
		// 3 × 0.21 = 0.63 → 1 cent.
		expect(invoiceTotals([{ amount: 1 }, { amount: 1 }, { amount: 1 }], 21)).toEqual({
			subtotal: 3,
			vat: 1,
			total: 4,
		});
		expect(invoiceTotals([{ amount: 49_595 }, { amount: 12_500 }], 21)).toEqual({
			subtotal: 62_095,
			vat: 13_040,
			total: 75_135,
		});
		expect(invoiceTotals([], 21)).toEqual({ subtotal: 0, vat: 0, total: 0 });
	});

	test("reordering lines or combining them before VAT preserves all totals", () => {
		const lines = fc.array(fc.record({ amount: fc.integer({ min: -1_000_000, max: 1_000_000 }) }));
		fc.assert(
			fc.property(lines, fc.constantFrom(0, 9, 21), (items, rate) => {
				const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
				const totals = invoiceTotals(items, rate);
				expect(totals.subtotal).toBe(subtotal);
				expect(totals.total).toBe(subtotal + totals.vat);
				expect(totals).toEqual(invoiceTotals(items.toReversed(), rate));
				expect(totals).toEqual(invoiceTotals([{ amount: subtotal }], rate));
			}),
		);
	});

	test("a credit reverses every cent of the line and its VAT, including half cents", () => {
		const quantity = fc.integer({ min: 1, max: 10_000 }).map((hundredths) => hundredths / 100);
		fc.assert(
			fc.property(
				quantity,
				fc.integer({ min: 1, max: 1_000_000 }),
				fc.constantFrom(9, 21),
				(count, price, rate) => {
					const charge = lineAmount(count, price);
					const credit = lineAmount(count, -price);
					expect(charge + credit).toBe(0);
					expect(vatOf(charge, rate) + vatOf(credit, rate)).toBe(0);
				},
			),
			{
				examples: [
					[0.29, 50, 9],
					[1.5, 333, 21],
					[1, 1050, 21],
				],
			},
		);
	});
});

describe("status", () => {
	const due = day("2026-10-07");

	test("a sent invoice is overdue from the day after its due date", () => {
		const sent = { status: "sent" as const, dueOn: due };
		expect(isOverdue(sent, day("2026-10-07"))).toBe(false);
		expect(isOverdue(sent, day("2026-10-08"))).toBe(true);
		expect(invoiceState(sent, day("2026-10-08"))).toBe("overdue");
		expect(invoiceState(sent, day("2026-10-01"))).toBe("sent");
	});

	test.each(["draft", "paid", "void"] as const)("a %s invoice is never overdue", (status) => {
		expect(invoiceState({ status, dueOn: due }, day("2027-01-01"))).toBe(status);
	});

	test("a draft is issued or voided; a sent invoice paid or voided; then it's final", () => {
		const allowed = invoiceStatuses.flatMap((from) =>
			invoiceStatuses.filter((to) => canChange(from, to)).map((to) => `${from} → ${to}`),
		);
		expect(allowed).toEqual(["draft → sent", "draft → void", "sent → paid", "sent → void"]);
	});

	test("only a draft can be edited", () => {
		expect(invoiceStatuses.filter(isEditable)).toEqual(["draft"]);
	});
});

describe("lines", () => {
	const order = { id: 7, number: "ORD-2026-00007", description: "Leak at main seal" };
	const detail = "Materials and labour";

	test("an order is its costs and labour, then each adjustment, adding up to its total", () => {
		const lines = orderLines(
			order,
			{
				costs: [{ amount: 12_000 }],
				labor: 8500,
				adjustments: [
					{
						label: "Covered by CTR-2026-0001 (Standard)",
						detail: "Labour included",
						amount: -8500,
					},
				],
				total: 12_000,
			},
			detail,
		);
		expect(lines).toEqual([
			{
				description: "ORD-2026-00007: Leak at main seal",
				detail: "Materials and labour",
				quantity: 1,
				unitPrice: 20_500,
				amount: 20_500,
				orderId: 7,
				source: null,
			},
			{
				description: "Covered by CTR-2026-0001 (Standard)",
				detail: "Labour included",
				quantity: 1,
				unitPrice: -8500,
				amount: -8500,
				orderId: 7,
				source: null,
			},
		]);
		expect(lines.reduce((sum, line) => sum + line.amount, 0)).toBe(12_000);
	});

	test("the invoice lines add up to the order price, including fees and discounts", () => {
		const cents = fc.integer({ min: 0, max: 1_000_000 });
		const changes = fc.array(fc.integer({ min: -1_000_000, max: 1_000_000 }));
		fc.assert(
			fc.property(fc.array(cents), cents, changes, (amounts, labor, fees) => {
				const costs = amounts.map((amount) => ({ amount }));
				const adjustments = fees.map((amount) => ({ label: "Adjustment", amount }));
				const total = Math.max(
					0,
					[...amounts, ...fees].reduce((sum, amount) => sum + amount, labor),
				);
				const description = costs.length ? detail : "Labour";
				const lines = orderLines(order, { costs, labor, adjustments, total }, description);
				expect(lines).toHaveLength(1 + fees.length);
				expect(lines[0].detail).toBe(description);
				expect(lines.reduce((sum, line) => sum + line.amount, 0)).toBe(total);
				expect(lines.map((line) => line.unitPrice)).toEqual(lines.map((line) => line.amount));
			}),
			{
				examples: [
					[[], 200, []],
					[[100, 50], 200, []],
					[[], 100, [-300, 50]],
				],
			},
		);
	});

	test("adjustments that take off more than the order costs stop at zero, like its total", () => {
		const lines = orderLines(
			order,
			{
				costs: [{ amount: 1000 }],
				labor: 2000,
				adjustments: [
					{ label: "Goodwill", amount: -1500 },
					{ label: "Covered", amount: -2500 },
				],
				total: 0,
			},
			detail,
		);
		expect(lines.map((line) => line.amount)).toEqual([3000, -1500, -1500]);
		expect(lines[2].unitPrice).toBe(-1500);
	});

	test("another module's item keeps its reference", () => {
		expect(
			itemLine({
				reference: "contracts:3:2026-10-01",
				description: "Service contract CTR-2026-0003 (Premium)",
				quantity: 1,
				unitPrice: 45_000,
			}),
		).toEqual({
			description: "Service contract CTR-2026-0003 (Premium)",
			detail: null,
			quantity: 1,
			unitPrice: 45_000,
			amount: 45_000,
			orderId: null,
			source: "contracts:3:2026-10-01",
		});
	});
});
