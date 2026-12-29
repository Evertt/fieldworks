import { expect, test } from "vite-plus/test";

import { replaceShown } from "#lib/server/forms.ts";

test("a form's choices replace what it showed, and leave the rest", () => {
	// All of it was shown: what's chosen is what's left.
	expect(replaceShown([1, 2], { shown: [1, 2], chosen: [2, 3] })).toEqual([2, 3]);
	expect(replaceShown([1, 2], { shown: [1, 2], chosen: [] })).toEqual([]);
	// 2 wasn't there to take off.
	expect(replaceShown([1, 2], { shown: [1], chosen: [] })).toEqual([2]);
	expect(replaceShown([1, 2], { shown: [], chosen: [3] })).toEqual([3, 1, 2]);
	// Nor is it added twice.
	expect(replaceShown([1], { shown: [], chosen: [1] })).toEqual([1]);
});
