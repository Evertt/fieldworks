/** Which answers no device keeps: some queries', and a page of all a list's rows. */
import { stringify } from "devalue";
import { expect, test } from "vite-plus/test";

import { SHEET_PAGE } from "#lib/list-download.ts";
import { isNeverKept } from "#lib/never-kept.ts";

/** A query's URL as SvelteKit asks for it. */
const url = (name: string, input: unknown) => {
	const payload = btoa(stringify(input)).replaceAll("+", "-").replaceAll("/", "_");
	return `/_app/remote/abc123/${name}?payload=${payload.replace(/=+$/, "")}`;
};
const list = (pageSize: number) => ({ q: "", filters: {}, sort: [], pageIndex: 0, pageSize });

test("where engineers are, and a spreadsheet's rows, are never kept", () => {
	expect(isNeverKept(url("getPositions", null))).toBe(true);
	expect(isNeverKept(url("getSuggestedMaterials", 42))).toBe(true);
	expect(isNeverKept(url("getMyJourney", 42))).toBe(true);
	expect(isNeverKept(`https://app.example${url("getOrders", list(500))}`)).toBe(true);
	expect(isNeverKept(url("getOrders", list(50)))).toBe(false);
	// The number elsewhere in the query says nothing.
	expect(isNeverKept(url("getOrders", { ...list(50), pageIndex: SHEET_PAGE }))).toBe(false);
	expect(isNeverKept("/_app/remote/abc123/getOrders")).toBe(false);
	expect(isNeverKept("/_app/remote/abc123/getOrder?payloads=%5B%22x%22%5D")).toBe(false);
});
