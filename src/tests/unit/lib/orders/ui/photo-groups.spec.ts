import { expect, test } from "vite-plus/test";

import { photoFacts, type OrderPhoto } from "#lib/orders/photos.ts";
import { photoGroups } from "#lib/orders/ui/photo-groups.ts";

const first = { id: 1, unitId: 17, phase: "before", deletable: true } as const;
const second = { id: 2, unitId: 17, deletable: true };
const third = { id: 3, unitId: 17, phase: "after", deletable: true } as const;
const another = { id: 4, unitId: 18, phase: "after", deletable: true } as const;
const photos = [first, second, third, another];

test("three on D-17, one on D-18: pair only the explicit phases, preserving all file references", () => {
	const groups = photoGroups(photos);
	expect(groups.map((g) => g.items.map((entry) => entry.photo.id))).toEqual([[1, 3], [2], [4]]);
	expect(groups.map((g) => g.pair)).toEqual([true, false, false]);
	expect(groups[0].items.map((e) => e.index)).toEqual([0, 2]);
	const unpaired = [first, second, { ...third, phase: undefined }, another];
	expect(photoGroups(unpaired).some((g) => g.pair)).toBe(false);
	expect(photoFacts(unpaired)).toBe(photoFacts(photos));
});

test("never infer a pair from capture order, a similar point, another audience or ambiguous phases", () => {
	const pairs = (items: OrderPhoto[]) => photoGroups(items).filter((g) => g.pair);
	expect(pairs([first, second])).toEqual([]);
	expect(pairs([first, { ...third, internal: true }])).toEqual([]);
	expect(pairs([first, { ...second, phase: "before" }, third])).toEqual([]);
	expect(
		pairs([
			{ ...first, unitId: undefined },
			{ ...third, unitId: undefined },
		]),
	).toEqual([]);
	const point = { unitId: 17, text: "Private point" };
	const separate = [
		{ ...point, id: 8, photoIds: [1] },
		{ ...point, id: 9, photoIds: [3] },
	];
	expect(photoGroups(photos, separate).some((g) => g.pair)).toBe(false);
	const together = [{ ...point, id: 8, photoIds: [1, 3] }];
	expect(photoGroups(photos, together).filter((g) => g.pair)).toHaveLength(1);
	expect(photoFacts(photos)).not.toContain("Private point");
});
