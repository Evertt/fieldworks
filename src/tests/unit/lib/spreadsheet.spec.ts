/** The workbooks the app makes: what a spreadsheet program finds in their cells. */
import { describe, expect, test } from "vite-plus/test";

import { overwriteGetTimeZone } from "#lib/dates.ts";
import { Cents, type SheetValue, toWorkbook } from "#lib/spreadsheet.ts";
import { day } from "#unit/temporal-support.ts";

import { readWorkbook } from "../../workbook.ts";

const written = async (rows: SheetValue[][]) =>
	readWorkbook(new Uint8Array(await (await toWorkbook([["A"], ...rows])).arrayBuffer())).slice(1);

describe("a workbook", () => {
	test("keeps text as it is: no number, day or formula is made of it", async () => {
		const text = [
			"000123",
			"1E10",
			"+31 6 12345678",
			"+10-3",
			'=HYPERLINK("https://evil.example")',
			"x;=1+1,y",
			" a <b> & c\nd ",
			"é 🚪",
		];
		expect(await written([text])).toEqual([text]);
	});

	test("has amounts in euros, and days and moments as the program counts them", async () => {
		overwriteGetTimeZone(() => "Europe/Amsterdam");
		// 1 January 2000 is Excel's day 36526.
		expect(
			await written([
				[new Cents(123_450), 1.5, day("2000-01-01"), Temporal.Instant.from("2000-01-01T11:00:00Z")],
			]),
		).toEqual([[1234.5, 1.5, 36526, 36526.5]]);
	});

	test("leaves out what isn't there, and characters a workbook can't have", async () => {
		expect(await written([[null, "a\u0000b\uD800", undefined, "", "c"]])).toEqual([
			[undefined, "ab", undefined, undefined, "c"],
		]);
	});

	test("refuses a value it can't show, rather than leave its cell empty", async () => {
		await expect(toWorkbook([["A"], [{ name: "x" } as never]])).rejects.toThrow("can't show");
	});
});
