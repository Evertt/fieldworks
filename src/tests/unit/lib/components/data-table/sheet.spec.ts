/**
 * A list as a spreadsheet: which columns it has and what they hold, and fetching all the rows of a
 * list a page at a time. (That each list's own columns do is `e2e/lists.sheet.test.ts`'s.)
 */
import { describe, expect, test, vi } from "vite-plus/test";

import type { DataTableColumnMeta } from "#lib/components/data-table/features.ts";
import { allRows } from "#lib/components/data-table/server-table.svelte.ts";
import { sheetColumns, sheetRows } from "#lib/components/data-table/sheet.ts";
import { SHEET_PAGE } from "#lib/list-download.ts";

const column = (
	id: string,
	meta: DataTableColumnMeta | undefined,
	{ visible = true, hideable = true } = {},
) => ({
	id,
	accessorFn: (row: Record<string, unknown>) => row[id],
	columnDef: { meta },
	getIsVisible: () => visible,
	getCanHide: () => hideable,
});

test("a list's sheet has the columns shown and those searched by, by their values", () => {
	const columns = sheetColumns([
		{ ...column("select", undefined), accessorFn: undefined },
		column("name", { label: "Name", sheet: [{ label: () => "Code", value: (row) => row.code }] }),
		column("status", { label: "Status", sheetValue: (value) => `Still ${value}` }),
		column("engineer", { label: "Engineer", none: () => "Unassigned" }),
		column("dueOn", { label: "Due", filter: "dateRange", none: () => "No date" }),
		column("starts", { label: "Period", sheetLabel: () => "Starts" }),
		column("hidden", { label: "Hidden" }, { visible: false }),
		column("serial", { label: "Serial" }, { visible: false, hideable: false }),
		column("search", undefined, { visible: false, hideable: false }),
		column("same", { label: "Same", sheet: false }),
	]);
	const row = { name: "De Vries", code: "C-1", status: "open", engineer: null, serial: "S-1" };
	expect(sheetRows(columns, [{ ...row, hidden: "x", search: "x", same: "x" }])).toEqual([
		["Name", "Code", "Status", "Engineer", "Due", "Starts", "Serial"],
		["De Vries", "C-1", "Still open", "Unassigned", null, undefined, "S-1"],
	]);
});

describe("all the rows of a list", () => {
	const ids = (count: number) => Array.from({ length: count }, (_, id) => ({ id }));
	/** A list's rows query, whose rows are `lists[n]` at its n-th request (the last from then on). */
	function served(lists: { id: number }[][], organizations = ["north"]) {
		let n = 0;
		const fetch = vi.fn((query: { pageIndex: number; pageSize: number }) => {
			const all = lists[Math.min(n, lists.length - 1)];
			const organizationId = organizations[Math.min(n, organizations.length - 1)];
			n++;
			const start = query.pageIndex * query.pageSize;
			const rows = all.slice(start, start + query.pageSize);
			return Promise.resolve({ rows, rowCount: all.length, query, key: "", organizationId });
		});
		return { fetch, rows: () => allRows({ pageIndex: 3, pageSize: 50 } as never, fetch as never) };
	}

	test("come a page at a time, in their order", async () => {
		const all = ids(SHEET_PAGE * 2 + 1);
		const { rows, fetch } = served([all]);
		expect(await rows()).toEqual(all);
		expect(fetch).toHaveBeenCalledTimes(3);
	});

	test("refresh a page still held by the client before using it", async () => {
		const refresh = vi.fn();
		const fetched = Object.assign(Promise.resolve({ rows: ids(1), rowCount: 1 }), {
			ready: true,
			refresh,
		});
		const fetch = vi.fn(() => fetched);
		await allRows({ pageIndex: 4, pageSize: 50 } as never, fetch as never);
		expect(fetch).toHaveBeenCalledWith({ pageIndex: 0, pageSize: SHEET_PAGE });
		expect(refresh).toHaveBeenCalledOnce();
	});

	test("start over when one goes meanwhile, which would leave out another", async () => {
		const all = ids(SHEET_PAGE + 10);
		const { rows } = served([all, all.slice(1)]);
		expect(await rows()).toEqual(all.slice(1));
	});

	test("fail when they keep changing, or are another organization's", async () => {
		const changing = Array.from({ length: 9 }, (_, i) => ids(SHEET_PAGE + 10 + i));
		await expect(served(changing).rows()).rejects.toThrow("kept changing");
		await expect(served([ids(SHEET_PAGE + 1)], ["north", "south"]).rows()).rejects.toThrow(
			"organization",
		);
	});
});
