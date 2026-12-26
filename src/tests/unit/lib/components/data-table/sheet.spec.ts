/**
 * A list as a spreadsheet: which columns it has, how it writes values, and that a column that shows
 * an amount says so (its value is in cents).
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, test } from "vite-plus/test";

import type { DataTableColumnMeta } from "#lib/components/data-table/features.ts";
import { toSheet } from "#lib/components/data-table/sheet.ts";
import { getLocale, overwriteGetLocale } from "#lib/paraglide/runtime.js";
import { day } from "#unit/temporal-support.ts";

const real = getLocale;
afterEach(() => overwriteGetLocale(real));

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
const lines = (sheet: string) =>
	sheet
		.replace(/^\uFEFF/, "")
		.trimEnd()
		.split("\r\n");

const columns = [
	{ ...column("select", undefined), accessorFn: undefined },
	column("name", { label: "Name", sheet: [{ label: () => "Code", value: (row) => row.code }] }),
	column("status", { label: "Status", filterOptions: [{ value: "open", label: "Still open" }] }),
	column("total", { label: "Total", money: true }),
	column("hours", { label: "Hours" }),
	column("dueOn", { label: "Due" }),
	column("hidden", { label: "Hidden" }, { visible: false }),
	column("serial", { label: "Serial" }, { visible: false, hideable: false }),
	column("search", undefined, { visible: false, hideable: false }),
	column("same", { label: "Same", sheet: false }),
];
const row = {
	name: 'Vries, "de"',
	code: "C-1",
	status: "open",
	total: 123_450,
	hours: 1.5,
	dueOn: day("2026-03-01"),
	hidden: "x",
	serial: "S-1",
	search: "x",
	same: "x",
};

describe("a list's spreadsheet", () => {
	test("has the columns shown and those searched by, with values a spreadsheet can count", () => {
		overwriteGetLocale(() => "en");
		const sheet = toSheet(columns, [row]);
		expect(sheet.startsWith("\uFEFF")).toBe(true);
		expect(lines(sheet)).toEqual([
			"Name,Code,Status,Total,Hours,Due,Serial",
			'"Vries, ""de""",C-1,Still open,1234.50,1.5,2026-03-01,S-1',
		]);
	});

	test("is written as the user's language writes numbers", () => {
		overwriteGetLocale(() => "nl");
		expect(lines(toSheet(columns, [row]))[1]).toBe(
			'"Vries, ""de""";C-1;Still open;1234,50;1,5;2026-03-01;S-1',
		);
	});

	test("leaves what isn't there empty, and doesn't let text be a formula", () => {
		overwriteGetLocale(() => "en");
		const text = [column("name", { label: "Name" }), column("total", { label: "Total" })];
		expect(
			lines(
				toSheet(text, [
					{ name: '=HYPERLINK("https://evil.example")', total: null },
					{ name: "+31 6 12345678", total: -5 },
					{ name: "+1+cmd|' /C calc'!A0", total: 0 },
				]),
			).slice(1),
		).toEqual([
			`"'=HYPERLINK(""https://evil.example"")",`,
			"+31 6 12345678,-5",
			"'+1+cmd|' /C calc'!A0,0",
		]);
	});
});

test("every column that shows an amount says it's money", () => {
	const root = join(import.meta.dirname, "../../../../../..");
	const files = globSync("src/{lib,modules}/*/list/*columns.ts", { cwd: root });
	expect(files.length).toBeGreaterThan(8);
	const missing = files.flatMap((file) =>
		readFileSync(join(root, file), "utf8")
			.split(/^(?=\t\w+: column\.)/m)
			.filter(
				(part) => /cell\.CurrencyCell|CreditedCell, \{/.test(part) && !part.includes("money: true"),
			)
			.map((part) => `${file}: ${part.trim().split(":", 1)[0]}`),
	);
	expect(missing).toEqual([]);
});
