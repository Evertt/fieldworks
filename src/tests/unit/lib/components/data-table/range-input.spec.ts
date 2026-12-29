import fc from "fast-check";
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
	test("adding or toggling ranges keeps up to ten distinct choices in order", () => {
		const token = fc.integer({ min: 1, max: 14 }).map((value) => value + "..");
		const edit = fc.tuple(token, fc.constantFrom("toggle", "add"));
		const full = Array.from({ length: 10 }, (_, i): [string, "add"] => [i + 1 + "..", "add"]);
		fc.assert(
			fc.property(fc.array(edit, { minLength: 1, maxLength: 30 }), (edits) => {
				let selected: readonly string[] = [];
				const expected = new Set<string>();
				for (const [token, action] of edits) {
					selected = changeRanges(selected, token, action);
					if (action === "toggle" && expected.has(token)) expected.delete(token);
					else if (expected.size < 10) expected.add(token);
					expect(selected).toEqual([...expected]);
				}
			}),
			{
				examples: [
					[[...full, ["11..", "add"], ["10..", "toggle"], ["1..", "add"], ["11..", "add"]]],
					[
						[
							["none", "toggle"],
							["next-7-days", "toggle"],
							["none", "toggle"],
						],
					],
				],
			},
		);
	});
});
