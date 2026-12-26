/**
 * Every list as a spreadsheet: that each of its columns, the modules' too, has something a
 * spreadsheet can show. (How all of a long list's rows get in it is `orders.list.test.ts`'s.)
 */
import { readFileSync } from "node:fs";

import { expect, test } from "vite-plus/test";

import { readWorkbook } from "../workbook.ts";
import { useApp } from "./app.ts";

const app = useApp();

/** What the seed gives no record of the list. */
const unseeded = new Set(["Last order", "Component number", "Article"]);

test.each([
	"/customers",
	"/engineers",
	"/equipment",
	"/orders",
	"/settings/deleted",
	"/condition",
	"/contracts",
	"/invoices",
	"/invoices/credit-notes",
	"/maintenance",
	"/materials",
	"/partner-programme",
	"/purchasing",
	"/purchasing/suppliers",
	"/quotations",
])("%s downloads", async (path) => {
	const { page } = app;
	await app.go(path);
	await page.getByRole("button", { name: "View", exact: true, expanded: false }).first().click();
	const [download] = await Promise.all([
		page.waitForEvent("download"),
		page.getByRole("menuitem", { name: "Download as spreadsheet" }).click(),
	]);
	const [head, ...lines] = readWorkbook(readFileSync(await download.path()));
	expect(head.every((name) => typeof name === "string")).toBe(true);
	// A column that's empty in every row has lost its value.
	const empty = head.filter((_, at) => lines.every((line) => line[at] === undefined));
	if (lines.length) expect(empty.filter((name) => !unseeded.has(name as string))).toEqual([]);
});
