import { describe, expect, test } from "vite-plus/test";

import { changeRanges, dateInput, numberInput } from "#lib/components/data-table/range-input.ts";

describe("building a range in the Filter menu", () => {
	test.each([
		[0.0000001, false],
		[1000000000001, false],
		[10000000000, true],
	] as const)("an invalid minimum %s doesn't open the range (money %s)", (bad, money) => {
		expect(numberInput(bad, 100, money)).toBeUndefined();
		expect(numberInput(null, 100, money)).toBe("..100");
	});
	test("orders reversed ends, writes prices in euros and ignores an empty range", () => {
		expect(numberInput(20, 1, false)).toBe("1..20");
		expect(numberInput(500.45, undefined, true)).toBe("500.45..");
		expect(numberInput(undefined, null, true)).toBeUndefined();
	});
	test("preserves relative ends and rejects invalid days", () => {
		expect(dateInput("today", "")).toBe("today..");
		expect(dateInput("", "")).toBeUndefined();
		expect(dateInput("2026-02-31", "")).toBeUndefined();
	});
	test("adds custom ranges once, toggles individual values, and frees a slot on removal", () => {
		const full = Array.from({ length: 10 }, (_, i) => String(i + 1));
		expect(changeRanges(full, "50..", "add")).toEqual(full);
		const less = changeRanges(full, "10", "toggle");
		expect(changeRanges(less, "1", "add")).toEqual(less);
		expect(changeRanges(less, "50..", "add")).toEqual([...less, "50.."]);
		const both = changeRanges(["none"], "next-7-days", "toggle");
		expect(both).toEqual(["none", "next-7-days"]);
		expect(changeRanges(both, "none", "toggle")).toEqual(["next-7-days"]);
	});
});
