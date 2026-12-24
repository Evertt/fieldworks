import { readFileSync } from "node:fs";

import { expect, test } from "vite-plus/test";

import { importCode } from "./code.ts";

test("all navigable import mappings use importCode and refuse unsafe path segments", () => {
	for (const [file, kind] of [
		["orders", "order"],
		["people", "customer"],
		["quotations", "quotation"],
		["invoices", "invoice"],
		["purchasing", "purchase"],
	] as const) {
		expect(readFileSync(new URL("./" + file + ".ts", import.meta.url), "utf8")).toContain(
			"importCode(",
		);
		for (const value of ["", "..", "%2f", "./", "a?", "b#", "a\\b", "a\n", "x".repeat(256)])
			expect(() => importCode(value, kind)).toThrow();
		expect(importCode("A-42", kind)).toBe("A-42");
	}
});
test("static siblings and the exact numeric portions used for numbering", () => {
	for (const [kind, value] of [
		["order", "statistics"],
		["order", "scan"],
		["order", "calendar"],
		["customer", "new"],
		["purchase", "sales"],
		["purchase", "suppliers"],
		["invoice", "credit-notes"],
		["order", "legacy9007199254740992"],
		["customer", "CUST-9007199254740991x"],
		["quotation", "Q-2026-9007199254740992"],
		["purchase", "PO-2026-+9999999999999999x"],
		["invoice", "INV-2025-9999999999999999"],
	] as const)
		expect(() => importCode(value, kind)).toThrow();
	expect(importCode("JOB-00000000000000001", "order")).toBe("JOB-00000000000000001");
});
