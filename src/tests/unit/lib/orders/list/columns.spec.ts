import type { TableState } from "@tanstack/svelte-table";
import { describe, expect, test, vi } from "vite-plus/test";

import { createAppTable } from "#lib/components/data-table/table.svelte.ts";
import { orderColumns, type OrderRow } from "#lib/orders/list/columns.ts";
import { at, freezeNow } from "#unit/temporal-support.ts";

const columns = orderColumns();

const order = (number: string, fields: Partial<OrderRow> = {}): OrderRow => ({
	id: Number(number.slice(-3)),
	number,
	type: "repair",
	status: "scheduled",
	priority: "normal",
	description: "Replace the seal",
	scheduledFor: at("2026-10-20 00:00"),
	completedAt: null,
	createdAt: at("2026-10-01 00:00"),
	laborHours: 1,
	customer: { id: 1, code: "CUS-001", name: "Acme" },
	equipment: {
		id: 1,
		name: null,
		model: "C15",
		manufacturer: "Caterpillar",
		serialNumber: "GEN-1",
	},
	unitCount: 1,
	engineer: { id: 1, name: "Sam", hourlyRate: 6000 },
	laborTotal: 6000,
	total: 6000,
	tags: [],
	moduleValues: {},
	...fields,
});

/** The order numbers the table shows for `rows` in the given state. */
const shown = (rows: OrderRow[], state: Partial<TableState<never>>) =>
	createAppTable({ columns, data: rows, initialState: state })
		.getRowModel()
		.rows.map((row) => row.original.number);

describe("priority", () => {
	const rows = [
		order("ORD-001", { priority: "normal" }),
		order("ORD-002", { priority: "urgent" }),
		order("ORD-003", { priority: "low" }),
		order("ORD-004", { priority: "high" }),
	];

	test("sorts by urgency rather than alphabetically", () => {
		expect(shown(rows, { sorting: [{ id: "priority", desc: false }] })).toEqual([
			"ORD-003",
			"ORD-001",
			"ORD-004",
			"ORD-002",
		]);
		expect(shown(rows, { sorting: [{ id: "priority", desc: true }] })[0]).toBe("ORD-002");
	});

	test("filters on the chosen priorities", () => {
		const filters = [{ id: "priority", value: ["high", "urgent"] }];
		expect(shown(rows, { columnFilters: filters })).toEqual(["ORD-002", "ORD-004"]);
	});
});

describe("orders still to be assigned or scheduled", () => {
	const rows = [
		order("ORD-001", { engineer: null, scheduledFor: null }),
		order("ORD-002", { engineer: { id: 2, name: "Bo", hourlyRate: 6000 } }),
		order("ORD-003", { engineer: { id: 3, name: "Ann", hourlyRate: 6000 } }),
	];

	test.each([false, true])("come last when sorting by engineer (descending: %s)", (desc) => {
		expect(shown(rows, { sorting: [{ id: "engineer", desc }] }).at(-1)).toBe("ORD-001");
	});

	test.each([false, true])("come last when sorting by date (descending: %s)", (desc) => {
		expect(shown(rows, { sorting: [{ id: "scheduledFor", desc }] }).at(-1)).toBe("ORD-001");
	});

	test("are kept by `none` in the engineer filter, with or without engineers", () => {
		const byEngineer = (value: string[]) =>
			shown(rows, { columnFilters: [{ id: "engineer", value }] });
		expect(byEngineer(["none"])).toEqual(["ORD-001"]);
		expect(byEngineer(["none", "3"])).toEqual(["ORD-001", "ORD-003"]);
		expect(byEngineer(["2"])).toEqual(["ORD-002"]);
	});
});

test.each([false, true])(
	"new installations come last when sorting by equipment (descending: %s)",
	(desc) => {
		const rows = [
			order("ORD-001", { equipment: null }),
			order("ORD-002", {
				equipment: {
					id: 2,
					name: null,
					model: "XR9",
					manufacturer: "Daikin",
					serialNumber: "CHL-9",
				},
			}),
			order("ORD-003"),
		];
		expect(shown(rows, { sorting: [{ id: "equipment", desc }] }).at(-1)).toBe("ORD-001");
	},
);

test("new installations are kept by `none` in the equipment filter", () => {
	const rows = [order("ORD-001", { equipment: null }), order("ORD-002")];
	const byUnit = (value: string[]) => shown(rows, { columnFilters: [{ id: "equipment", value }] });
	expect(byUnit(["none"])).toEqual(["ORD-001"]);
	expect(byUnit(["GEN-1"])).toEqual(["ORD-002"]);
	expect(byUnit(["none", "GEN-1"])).toEqual(["ORD-001", "ORD-002"]);
});

test("the search finds orders by number, customer, equipment and engineer", () => {
	const rows = [
		order("ORD-001"),
		order("ORD-002", {
			customer: { id: 2, code: "CUS-002", name: "Bolt Logistics" },
			equipment: { id: 2, name: null, model: "XR9", manufacturer: "Daikin", serialNumber: "CHL-9" },
			engineer: { id: 2, name: "Priya", hourlyRate: 6000 },
		}),
	];
	for (const search of ["ord-002", "bolt", "daikin xr9", "priya"]) {
		expect(shown(rows, { globalFilter: search }), search).toEqual(["ORD-002"]);
	}
});

test("the date filters keep the orders on the days of a range, a preset's on the day it's read", () => {
	freezeNow(at("2026-10-14 12:00"));
	try {
		const rows = [
			order("ORD-001", {
				scheduledFor: at("2026-10-12 08:00"),
				createdAt: at("2026-09-30 00:00"),
			}),
			order("ORD-002", { scheduledFor: at("2026-10-19 08:00") }),
			order("ORD-003", { scheduledFor: null }),
		];
		const by = (id: string, range: string) =>
			shown(rows, { columnFilters: [{ id, value: [range] }] });
		expect(by("scheduledFor", "this-week")).toEqual(["ORD-001"]);
		expect(by("scheduledFor", "2026-10-13..")).toEqual(["ORD-002"]);
		// Unscheduled orders are in no range.
		expect(by("scheduledFor", "..2026-12-31")).toEqual(["ORD-001", "ORD-002"]);
		expect(by("createdAt", "last-month")).toEqual(["ORD-001"]);
		// Several values, `none` among them: unscheduled or next week.
		expect(
			shown(rows, { columnFilters: [{ id: "scheduledFor", value: ["none", "next-week"] }] }),
		).toEqual(["ORD-002", "ORD-003"]);
	} finally {
		vi.restoreAllMocks();
	}
});

test("the total filters by amounts in euros, on the cents the table shows", () => {
	const rows = [
		order("ORD-001", { total: 49_999 }),
		order("ORD-002", { total: 50_000 }),
		order("ORD-003", { total: 1250 }),
	];
	const by = (...value: string[]) => shown(rows, { columnFilters: [{ id: "total", value }] });
	expect(by("500..")).toEqual(["ORD-002"]);
	expect(by("..499.99")).toEqual(["ORD-001", "ORD-003"]);
	expect(by("12.5", "500")).toEqual(["ORD-002", "ORD-003"]);
});

test("the type and status filters keep the chosen values", () => {
	const rows = [
		order("ORD-001", { type: "repair", status: "quote" }),
		order("ORD-002", { type: "inspection", status: "completed" }),
		order("ORD-003", { type: "repair", status: "completed" }),
	];
	const filters = [
		{ id: "type", value: ["repair"] },
		{ id: "status", value: ["completed", "invoiced"] },
	];
	expect(shown(rows, { columnFilters: filters })).toEqual(["ORD-003"]);
});
