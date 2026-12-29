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

test("moving a unit by one keeps the rest in order and stops at both ends", () => {
	expect(moveUnit([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
	expect(moveUnit([1, 2], 0, 1)).toEqual([2, 1]);
	expect(moveUnit([1, 2], 0, -1)).toEqual([1, 2]);
	expect(moveUnit([1, 2], 1, 1)).toEqual([1, 2]);
});
