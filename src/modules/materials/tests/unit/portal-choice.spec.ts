/** What the portal's material picker finds for what's typed. */
import { expect, test } from "vite-plus/test";

import { materialsFound, SHOWN } from "#modules/materials/portal/material-choice.ts";

const materials = [
	{ id: 1, name: "Door seal", sku: "MAT-0001" },
	{ id: 2, name: "Hinge, heavy", sku: "MAT-0002" },
	{ id: 3, name: "Seal kit", sku: "XK-7" },
];
const inVan = ({ id }: { id: number }) => id === 3;
const ids = (found: ReturnType<typeof materialsFound>) => [
	found.theirs.map((each) => each.id),
	found.others.map((each) => each.id),
];

test("finds every word, in the name or the number, in any order and case", () => {
	expect(ids(materialsFound(materials, "SEAL door", () => false))).toEqual([[], [1]]);
	expect(ids(materialsFound(materials, "mat hinge", () => false))).toEqual([[], [2]]);
	expect(ids(materialsFound(materials, "nothing", () => false))).toEqual([[], []]);
});

test("puts what's in the van first, and shows everything until something is typed", () => {
	expect(ids(materialsFound(materials, "", inVan))).toEqual([[3], [1, 2]]);
	expect(ids(materialsFound(materials, "seal", inVan))).toEqual([[3], [1]]);
});

test("shows so many at a time, and says there are more", () => {
	const many = Array.from({ length: SHOWN + 5 }, (_, id) => ({ id, name: "Bolt", sku: `B-${id}` }));
	const found = materialsFound(many, "bolt", ({ id }) => id === SHOWN + 4);
	expect(found.theirs).toHaveLength(1);
	expect(found.others).toHaveLength(SHOWN - 1);
	expect(found.more).toBe(true);
	expect(materialsFound(materials, "", inVan).more).toBe(false);
});

test("an exact SKU precedes even a full van of partial matches", () => {
	const van = Array.from({ length: SHOWN }, (_, i) => ({
		id: i + 10,
		name: "Kit",
		sku: `MAT-0001-${i}`,
	}));
	const found = materialsFound([...van, ...materials], " mat-0001 ", (item) => van.includes(item));
	expect(found.exact).toEqual(materials[0]);
	expect(found.theirs).toEqual(van.slice(0, SHOWN - 1));
	expect(found.others).toEqual([]);
	expect(found.more).toBe(true);
});
