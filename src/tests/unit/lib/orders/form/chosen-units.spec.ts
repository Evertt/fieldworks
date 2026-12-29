import fc from "fast-check";
import { expect, test } from "vite-plus/test";

import { chosenUnitIds, toggleUnits, moveUnit } from "#lib/orders/form/chosen-units.ts";

test("the order's own units until the field has a value", () => {
	expect(chosenUnitIds(undefined, [14, 11])).toEqual([14, 11]);
	expect(chosenUnitIds(undefined, [])).toEqual([]);
});

test("the field's, in their order, once it has a value", () => {
	expect(chosenUnitIds(["11", "20"], [14, 11])).toEqual([11, 20]);
});

test("none once all are taken off, not the order's again", () => {
	expect(chosenUnitIds([], [14, 11])).toEqual([]);
});

test("adding a partly selected site keeps previous choices first, selecting it again removes only that site", () => {
	const chosen = toggleUnits([9, 2], [1, 2, 3]);
	expect(chosen).toEqual([9, 2, 1, 3]);
	expect(toggleUnits(chosen, [1, 2, 3])).toEqual([9]);
	expect(toggleUnits(chosen, [2])).toEqual([9, 1, 3]);
});

test("selecting a site preserves previous choices and never duplicates a unit", () => {
	const group = fc.uniqueArray(fc.integer({ min: 1, max: 12 }), { minLength: 1, maxLength: 8 });
	fc.assert(
		fc.property(group, group, (before, site) => {
			const after = toggleUnits(before, site);
			const others = before.filter((id) => !site.includes(id));
			expect(after.filter((id) => !site.includes(id))).toEqual(others);
			if (site.every((id) => before.includes(id))) expect(after).toEqual(others);
			else {
				expect(after.slice(0, before.length)).toEqual(before);
				expect(new Set(after)).toEqual(new Set([...before, ...site]));
				expect(new Set(after).size).toBe(after.length);
				expect(toggleUnits(after, site)).toEqual(others);
			}
		}),
	);
});

test("moving a unit one place preserves every other unit's order and stops at both ends", () => {
	const ids = fc.uniqueArray(fc.integer({ min: 1, max: 1000 }), { minLength: 1, maxLength: 20 });
	fc.assert(
		fc.property(ids, fc.nat(), fc.constantFrom(-1, 1), (chosen, position, by) => {
			const index = position % chosen.length;
			const id = chosen[index];
			const actual = moveUnit(chosen, index, by);
			const target = Math.max(0, Math.min(index + by, chosen.length - 1));
			expect(actual[target]).toBe(id);
			expect(actual.toSpliced(target, 1)).toEqual(chosen.toSpliced(index, 1));
		}),
		{
			examples: [
				[[1, 2, 3], 2, -1],
				[[1, 2], 0, 1],
				[[1, 2], 0, -1],
				[[1, 2], 1, 1],
			],
		},
	);
});
