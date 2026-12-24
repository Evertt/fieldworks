import { describe, expect, test } from "vite-plus/test";

import { type CountedOrder, yearStatistics } from "#lib/orders/statistics/statistics.ts";

function summarize(orders: CountedOrder[]) {
	const stats = yearStatistics(2026);
	orders.forEach(stats.add);
	return stats.result();
}
const made = (day: string, rest: Partial<CountedOrder> = {}): CountedOrder => ({
	type: "repair",
	status: "completed",
	createdAt: Temporal.Instant.from(`${day}T12:00:00Z`).epochMilliseconds / 1000,
	customerId: 1,
	engineerId: 1,
	completedAt: null,
	laborHours: 0,
	customer: "Acme",
	engineer: "Sam",
	...rest,
});

describe("a year's orders", () => {
	test("are counted in the month they were made, by their status now", () => {
		const months = summarize([
			made("2026-01-10"),
			made("2026-01-20", { status: "cancelled" }),
			made("2026-12-05"),
		]).months;
		expect(months).toHaveLength(12);
		expect(months[0]).toMatchObject({ completed: 1, cancelled: 1, quote: 0 });
		expect(months[11].completed).toBe(1);
		expect(months[5].completed).toBe(0);
	});

	test("say per type how many were done, and the median of the days it took", () => {
		const done = (day: string) => ({
			completedAt: Temporal.Instant.from(`${day}T15:00:00Z`).epochMilliseconds / 1000,
		});
		const [repair, ...others] = summarize([
			made("2026-03-01", { ...done("2026-03-02"), laborHours: 1.1 }),
			made("2026-03-01", { ...done("2026-03-05"), laborHours: 2.2 }),
			made("2026-03-01", { ...done("2026-03-31") }),
			made("2026-03-01", { status: "cancelled" }),
			made("2026-03-01", { status: "scheduled" }),
		]).types;
		expect(repair).toEqual({ type: "repair", made: 5, done: 3, cancelled: 1, hours: 3.3, days: 4 });
		expect(others).toEqual([]);
		expect(summarize([made("2026-03-01", { status: "quote" })]).types[0].days).toBeNull();
	});

	test("name the busiest customers, and what each engineer finished", () => {
		const orders = [
			made("2026-01-01", { customerId: 2, customer: "Bravo", engineer: null }),
			made("2026-01-01", { customer: "Acme", laborHours: 2 }),
			made("2026-01-01", { customer: "Acme", status: "scheduled" }),
		];
		expect(summarize(orders).customers.map(({ name, made: count }) => [name, count])).toEqual([
			["Acme", 2],
			["Bravo", 1],
		]);
		expect(summarize(orders).engineers).toEqual([{ name: "Sam", done: 1, hours: 2 }]);
	});
});
test("namesakes stay separate and missing or impossible elapsed times do not skew the median", () => {
	const stats = summarize([
		made("2026-03-01"),
		made("2026-03-01", { customerId: 2, engineerId: 2, completedAt: 1 }),
		made("2026-03-01", {
			completedAt: Temporal.Instant.from("2026-03-04T12:00Z").epochMilliseconds / 1000,
		}),
	]);
	expect(stats.customers.map((row) => row.made)).toEqual([2, 1]);
	expect(stats.engineers.map((row) => row.done)).toEqual([2, 1]);
	expect(stats.types[0].days).toBe(3);
});
