import { describe, expect, test } from "vite-plus/test";

import {
	busiest,
	type CountedOrder,
	perEngineer,
	perMonth,
	perType,
} from "#lib/orders/statistics/statistics.ts";

const made = (day: string, rest: Partial<CountedOrder> = {}): CountedOrder => ({
	type: "repair",
	status: "completed",
	createdAt: Temporal.Instant.from(`${day}T12:00:00Z`),
	completedAt: null,
	laborHours: 0,
	customer: "Acme",
	engineer: "Sam",
	...rest,
});

describe("a year's orders", () => {
	test("are counted in the month they were made, by their status now", () => {
		const months = perMonth(
			[made("2026-01-10"), made("2026-01-20", { status: "cancelled" }), made("2026-12-05")],
			2026,
		);
		expect(months).toHaveLength(12);
		expect(months[0]).toMatchObject({ completed: 1, cancelled: 1, quote: 0 });
		expect(months[11].completed).toBe(1);
		expect(months[5].completed).toBe(0);
	});

	test("say per type how many were done, and the median of the days it took", () => {
		const done = (day: string) => ({ completedAt: Temporal.Instant.from(`${day}T15:00:00Z`) });
		const [repair, ...others] = perType([
			made("2026-03-01", { ...done("2026-03-02"), laborHours: 1.1 }),
			made("2026-03-01", { ...done("2026-03-05"), laborHours: 2.2 }),
			made("2026-03-01", { ...done("2026-03-31") }),
			made("2026-03-01", { status: "cancelled" }),
			made("2026-03-01", { status: "scheduled" }),
		]);
		expect(repair).toEqual({ type: "repair", made: 5, done: 3, cancelled: 1, hours: 3.3, days: 4 });
		expect(others).toEqual([]);
		expect(perType([made("2026-03-01", { status: "quote" })])[0].days).toBeNull();
	});

	test("name the busiest customers, and what each engineer finished", () => {
		const orders = [
			made("2026-01-01", { customer: "Bravo", engineer: null }),
			made("2026-01-01", { customer: "Acme", laborHours: 2 }),
			made("2026-01-01", { customer: "Acme", status: "scheduled" }),
		];
		expect(busiest(orders).map(({ name, made: count }) => [name, count])).toEqual([
			["Acme", 2],
			["Bravo", 1],
		]);
		expect(perEngineer(orders)).toEqual([{ name: "Sam", done: 1, hours: 2 }]);
	});
});
