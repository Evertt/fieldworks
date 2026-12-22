import fc from "fast-check";
import { expect, test } from "vite-plus/test";

import { contractMonths, monthlyFee, monthReference } from "#modules/contracts/server/billing.ts";
import { day } from "#unit/temporal-support.ts";

const year = { startsOn: day("2026-01-01"), endsOn: day("2026-12-31") };
const days = (months: { startsOn: Temporal.PlainDate; endsOn: Temporal.PlainDate }[]) =>
	months.map((m) => [m.startsOn.toString(), m.endsOn.toString()]);

test("a contract from the first runs in calendar months", () => {
	const months = contractMonths(year, day("2026-01-01"), day("2026-12-31"));
	expect(months).toHaveLength(12);
	expect(months[1]).toEqual({ startsOn: day("2026-02-01"), endsOn: day("2026-02-28") });
	expect(months[11]).toEqual({ startsOn: day("2026-12-01"), endsOn: day("2026-12-31") });
});

test("only the months that start in the period, both days included", () => {
	expect(days(contractMonths(year, day("2026-03-01"), day("2026-05-01")))).toEqual(
		days([
			{ startsOn: day("2026-03-01"), endsOn: day("2026-03-31") },
			{ startsOn: day("2026-04-01"), endsOn: day("2026-04-30") },
			{ startsOn: day("2026-05-01"), endsOn: day("2026-05-31") },
		]),
	);
	// A month is billed in advance: from its first day, in full.
	expect(contractMonths(year, day("2026-10-01"), day("2026-10-07"))).toEqual([
		{ startsOn: day("2026-10-01"), endsOn: day("2026-10-31") },
	]);
	expect(contractMonths(year, day("2026-10-02"), day("2026-10-31"))).toEqual([]);
});

test("nothing before the contract starts or after it ends", () => {
	expect(contractMonths(year, day("2025-01-01"), day("2025-12-31"))).toEqual([]);
	expect(contractMonths(year, day("2027-01-01"), day("2027-12-31"))).toEqual([]);
});

test("mid-month starts run to the day before, and the last month ends with the contract", () => {
	const contract = { startsOn: day("2026-01-31"), endsOn: day("2026-04-15") };
	expect(days(contractMonths(contract, day("2026-01-01"), day("2026-12-31")))).toEqual(
		days([
			{ startsOn: day("2026-01-31"), endsOn: day("2026-02-27") },
			{ startsOn: day("2026-02-28"), endsOn: day("2026-03-30") },
			{ startsOn: day("2026-03-31"), endsOn: day("2026-04-15") },
		]),
	);
});

const contracts = fc
	.record({
		start: fc.integer({ min: 0, max: 14_609 }),
		length: fc.integer({ min: 0, max: 730 }),
	})
	.map(({ start, length }) => {
		const startsOn = day("2000-01-01").add({ days: start });
		return { startsOn, endsOn: startsOn.add({ days: length }) };
	});

test("billing periods cover every contract day exactly once", () => {
	fc.assert(
		fc.property(contracts, (contract) => {
			const months = contractMonths(contract, contract.startsOn, contract.endsOn);
			let next = contract.startsOn;
			for (const { startsOn, endsOn } of months) {
				expect(startsOn.equals(next)).toBe(true);
				expect(Temporal.PlainDate.compare(endsOn, startsOn)).toBeGreaterThanOrEqual(0);
				expect(Temporal.PlainDate.compare(endsOn, contract.endsOn)).toBeLessThanOrEqual(0);
				next = endsOn.add({ days: 1 });
			}
			expect(next.equals(contract.endsOn.add({ days: 1 }))).toBe(true);
		}),
		{ examples: [[{ startsOn: day("2024-02-29"), endsOn: day("2024-02-29") }]] },
	);
});

test("adjacent windows bill exactly the starts in their union, without splitting a fee", () => {
	const offset = fc.integer({ min: -31, max: 730 });
	const span = fc.integer({ min: 0, max: 365 });
	fc.assert(
		fc.property(contracts, offset, span, span, (contract, start, left, right) => {
			const from = contract.startsOn.add({ days: start });
			const split = from.add({ days: left });
			const until = split.add({ days: right + 1 });
			const whole = contractMonths(contract, from, until);
			const expected = contractMonths(contract, contract.startsOn, contract.endsOn).filter(
				({ startsOn }) =>
					Temporal.PlainDate.compare(startsOn, from) >= 0 &&
					Temporal.PlainDate.compare(startsOn, until) <= 0,
			);
			expect(days(whole)).toEqual(days(expected));
			expect(
				days([
					...contractMonths(contract, from, split),
					...contractMonths(contract, split.add({ days: 1 }), until),
				]),
			).toEqual(days(whole));
		}),
		{
			examples: [
				[year, 0, 30, 0],
				[year, 0, 31, 0],
			],
		},
	);
});

test("the 31st returns after short months, including leap February", () => {
	fc.assert(
		fc.property(fc.integer({ min: 1900, max: 2100 }), (y) => {
			const startsOn = day(`${y}-01-31`);
			const endsOn = day(`${y}-12-31`);
			const months = contractMonths({ startsOn, endsOn }, startsOn, endsOn);
			expect(months).toHaveLength(12);
			for (const [index, month] of months.entries()) {
				expect(month.startsOn.month).toBe(index + 1);
				expect(month.startsOn.day).toBe(month.startsOn.daysInMonth);
			}
		}),
		{ examples: [[1900], [2000], [2024], [2026]] },
	);
});

test("each month's fee is an item with a reference of its own", () => {
	const [october] = contractMonths(year, day("2026-10-01"), day("2026-10-01"));
	expect(monthReference(12, october)).toBe("contracts:12:2026-10-01");
	expect(
		monthlyFee({ id: 12, monthlyFee: 45_000 }, october, {
			description: "Service contract CTR-2026-0012 (Premium)",
			detail: "Monthly fee, 1 Oct 2026 – 31 Oct 2026",
		}),
	).toEqual({
		reference: "contracts:12:2026-10-01",
		description: "Service contract CTR-2026-0012 (Premium)",
		detail: "Monthly fee, 1 Oct 2026 – 31 Oct 2026",
		quantity: 1,
		unitPrice: 45_000,
		date: day("2026-10-01"),
	});
});
