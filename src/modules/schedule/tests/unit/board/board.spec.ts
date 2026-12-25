import { describe, expect, test } from "vite-plus/test";

import type { OrderStatus } from "#lib/models.ts";
import {
	absentOn,
	applyMove,
	boardEngineers,
	byPriorityThenAge,
	cellKey,
	formatDay,
	formatWeekDay,
	formatWeek,
	groupByCell,
	leadSpan,
	load,
	movedOrder,
	namesOn,
	parseDay,
	weekDays,
} from "#modules/schedule/board/board.ts";
import { at, day } from "#unit/temporal-support.ts";

describe("days and weeks", () => {
	test("parseDay reads yyyy-mm-dd as that day", () => {
		expect(parseDay("2026-10-07")).toEqual(day("2026-10-07"));
		expect(parseDay("2026-02-31")).toBeUndefined();
		expect(parseDay("7 October")).toBeUndefined();
		expect(parseDay("")).toBeUndefined();
		expect(parseDay(null)).toBeUndefined();
	});

	test("a week has seven days, Monday to Sunday", () => {
		const days = weekDays(day("2026-10-26"));
		expect(days.map(String)).toEqual([
			"2026-10-26",
			"2026-10-27",
			"2026-10-28",
			"2026-10-29",
			"2026-10-30",
			"2026-10-31",
			"2026-11-01",
		]);
	});

	test("formatting", () => {
		expect(formatDay(day("2026-10-05"))).toBe("Mon 5 Oct");
		expect(formatWeekDay(day("2026-10-05"))).toBe("Mon 5");
		expect(formatWeek(day("2026-10-05"))).toMatch(/^5\s?–\s?11 Oct 2026$/);
	});
});

describe("the board", () => {
	/** An hour of a day of October 2026. */
	const on = (date: number, hours: number) =>
		at(`2026-10-${String(date).padStart(2, "0")} ${String(hours).padStart(2, "0")}:00`);
	/** Its engineer, there every day. */
	const led = (engineerId: number) => [{ id: engineerId, days: null }];
	const week = { from: day("2026-10-05"), until: day("2026-10-11") };
	const orders = [
		{ id: 1, engineerId: 7, crew: led(7), scheduledFor: on(6, 14) },
		{ id: 2, engineerId: 7, crew: led(7), scheduledFor: on(6, 8) },
		{ id: 3, engineerId: null, crew: [], scheduledFor: on(6, 9) },
		{ id: 4, engineerId: 9, crew: led(9), scheduledFor: on(7, 9) },
		{ id: 5, engineerId: 7, crew: led(7), scheduledFor: null },
	];

	test("groups orders by engineer and day, by time", () => {
		const cells = groupByCell(orders, [7, 9], week);
		expect([...cells.keys()].sort()).toEqual([
			"7/2026-10-06",
			"9/2026-10-07",
			"unassigned/2026-10-06",
		]);
		expect(cells.get(cellKey(7, day("2026-10-06")))!.map((o) => o.id)).toEqual([2, 1]);
		expect(cells.get(cellKey("unassigned", day("2026-10-06")))!.map((o) => o.id)).toEqual([3]);
	});

	test("a job of several days is on each, for a colleague on the days they work on it", () => {
		const long = {
			id: 6,
			engineerId: 7,
			crew: [...led(7), { id: 9, days: { fromDay: 1, untilDay: 1 } }],
			scheduledFor: on(6, 8),
			scheduledUntil: on(8, 17),
		};
		expect([...groupByCell([long], [7, 9], week).keys()].sort()).toEqual([
			"7/2026-10-06",
			"7/2026-10-07",
			"7/2026-10-08",
			"9/2026-10-07",
		]);
		// Only the days shown, and by name who is there on one.
		const wednesday = { from: day("2026-10-07"), until: day("2026-10-07") };
		expect(groupByCell([long], [7, 9], wednesday).size).toBe(2);
		const names = new Map([
			[7, "Eli"],
			[9, "Noa"],
		]);
		expect(namesOn(long, day("2026-10-06"), names)).toEqual(["Eli"]);
		expect(namesOn(long, day("2026-10-07"), names)).toEqual(["Eli", "Noa"]);
		// Until midnight isn't the day after.
		const evening = { ...long, crew: led(7), scheduledUntil: on(7, 0) };
		expect([...groupByCell([evening], [7], week).keys()]).toEqual(["7/2026-10-06"]);
	});

	test("orders of an engineer without a row count as unassigned", () => {
		const cells = groupByCell(orders, [7], week);
		expect(cells.get("unassigned/2026-10-07")!.map((o) => o.id)).toEqual([4]);
	});

	test("rows are the active engineers, and inactive ones with orders on the days shown", () => {
		const engineers = [
			{ id: 7, active: true },
			{ id: 8, active: false },
			{ id: 9, active: false },
			{ id: 10, active: true },
		];
		const rows = (days: Temporal.PlainDate[]) =>
			boardEngineers(engineers, orders, days).map((e) => e.id);
		expect(rows(weekDays(day("2026-10-05")))).toEqual([7, 9, 10]);
		expect(rows([day("2026-10-07")])).toEqual([7, 9, 10]);
		// The day view of another day of the week: 9's order is on the 7th.
		expect(rows([day("2026-10-06")])).toEqual([7, 10]);
	});

	test("the load of a cell", () => {
		expect([0, 1, 2, 3, 4, 6].map((count) => load(count))).toEqual([
			"none",
			"normal",
			"normal",
			"full",
			"over",
			"over",
		]);
		expect(load(2, 2)).toBe("full");
	});

	test("the backlog is most urgent first, then the longest waiting", () => {
		const backlog = [
			{ id: 1, priority: "normal" as const, createdAt: at("2026-10-01 00:00") },
			{ id: 2, priority: "urgent" as const, createdAt: at("2026-10-06 00:00") },
			{ id: 3, priority: "normal" as const, createdAt: at("2026-09-20 00:00") },
			{ id: 4, priority: "low" as const, createdAt: at("2026-08-01 00:00") },
			{ id: 5, priority: "high" as const, createdAt: at("2026-10-02 00:00") },
		];
		expect(backlog.sort(byPriorityThenAge).map((o) => o.id)).toEqual([2, 5, 3, 1, 4]);
	});
});

describe("planning an order", () => {
	const start = day("2026-10-05");
	const order = (id: number, status: OrderStatus, scheduledFor: Temporal.Instant | null) => ({
		id,
		status,
		scheduledFor,
		engineerId: scheduledFor ? 7 : null,
		crew: scheduledFor ? [{ id: 7, days: null }] : [],
	});
	const schedule = {
		start,
		orders: [
			order(1, "scheduled", at("2026-10-06 10:00")),
			order(2, "scheduled", at("2026-10-07 08:00")),
		],
		backlog: [order(3, "quote", null), order(4, "quote", null)],
	};

	test("moving an order within the week", () => {
		const moved = applyMove(schedule, {
			id: 1,
			engineerId: null,
			scheduledFor: at("2026-10-09 10:00"),
		});
		expect(moved.orders).toEqual([
			schedule.orders[1],
			{
				...schedule.orders[0],
				engineerId: null,
				crew: [],
				scheduledFor: at("2026-10-09 10:00"),
				scheduledUntil: null,
			},
		]);
		expect(moved.backlog).toEqual(schedule.backlog);
	});

	test("planning an order from the backlog", () => {
		const moved = applyMove(schedule, {
			id: 3,
			engineerId: 9,
			scheduledFor: at("2026-10-08 09:00"),
		});
		expect(moved.backlog.map((o) => o.id)).toEqual([4]);
		expect(moved.orders.at(-1)).toEqual({
			id: 3,
			status: "scheduled",
			engineerId: 9,
			crew: [{ id: 9, days: null }],
			scheduledFor: at("2026-10-08 09:00"),
			scheduledUntil: null,
		});
	});

	test("an order moved out of the week leaves the board", () => {
		const moved = applyMove(schedule, {
			id: 2,
			engineerId: 7,
			scheduledFor: at("2026-10-12 08:00"),
		});
		expect(moved.orders.map((o) => o.id)).toEqual([1]);
	});

	test("whoever gets it works on all its days, a colleague on the ones they have", () => {
		const long = {
			...schedule.orders[0],
			scheduledUntil: at("2026-10-08 17:00"),
			crew: [
				{ id: 7, days: null },
				{ id: 9, days: { fromDay: 1, untilDay: 1 } },
			],
		};
		const saturday = at("2026-10-10 10:00");
		expect(leadSpan(movedOrder(long, { engineerId: 8, scheduledFor: saturday }))).toEqual({
			from: day("2026-10-10"),
			until: day("2026-10-12"),
		});
		expect(leadSpan(movedOrder(long, { engineerId: 9, scheduledFor: saturday }))).toEqual({
			from: day("2026-10-11"),
			until: day("2026-10-11"),
		});
	});

	test("an unknown order changes nothing", () => {
		expect(
			applyMove(schedule, { id: 99, engineerId: 7, scheduledFor: at("2026-10-05 09:00") }),
		).toBe(schedule);
	});
});

test("a planning warning includes the last day away and respects an open-ended absence", () => {
	const start = day("2026-10-05");
	const leave = { start, end: start, engineerId: 21, label: "Leave" };
	const sick = { ...leave, end: null, engineerId: 22, label: "Sick" };
	expect(absentOn([leave, sick], start.subtract({ days: 1 }))).toEqual([]);
	expect(absentOn([leave, sick], start)).toEqual([leave, sick]);
	expect(absentOn([leave, sick], start.add({ days: 1 }))).toEqual([sick]);
});
