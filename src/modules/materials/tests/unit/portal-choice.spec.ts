/** What the portal's material picker finds for what's typed. */
import { expect, test } from "vite-plus/test";

import {
	materialsFound,
	scannedMaterials,
	SHOWN,
} from "#modules/materials/engineer/material-choice.ts";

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

const code = (rawValue: string) => ({ rawValue, format: "code_128" as const });

test("scans only exact codes, even with no supplier codes or with shared codes", () => {
	const roller = { id: 4, name: "Roller", sku: "R-17", supplierCode: "0012345" };
	const kit = { ...materials[2], supplierCode: roller.supplierCode };
	expect(scannedMaterials(materials, [code("XK-7")])).toEqual([materials[2]]);
	expect(scannedMaterials(materials, [code("0012345")])).toEqual([]);
	expect(scannedMaterials([roller], [code(" 0012345 ")])).toEqual([roller]);
	expect(scannedMaterials([roller, kit], [code("0012345")])).toEqual([roller, kit]);
	expect(scannedMaterials([roller, { ...kit, supplierCode: "R-17" }], [code("R-17")])).toHaveLength(
		2,
	);
	expect(scannedMaterials([roller], [code("0012345"), code("R-17")])).toEqual([roller]);
	expect(scannedMaterials([roller], ["", "Roller", "r-17", "12345", "00123"].map(code))).toEqual(
		[],
	);
	expect(materialsFound([roller], "12345", inVan).others).toEqual([roller]);
});

test("ignores equipment and web links beside a real label and returns every distinct part in view", () => {
	const url = { rawValue: "https://example.org/q/7", format: "qr_code" } as const;
	const ean = { rawValue: "4006381333931", format: "ean_13" } as const;
	const roller = { ...materials[0], supplierCode: ean.rawValue };
	const items = [roller, { ...materials[1], supplierCode: url.rawValue }];
	expect(scannedMaterials(items, [url, code("/q/7"), code("javascript:alert(1)")])).toEqual([]);
	expect(scannedMaterials(items, [url, ean])).toEqual([roller]);
	expect(scannedMaterials(items, [url, ean, code(items[1].sku)])).toEqual(items);
});

test("matches both representations of UPC-A without stripping zeros from other codes", () => {
	const upc = { ...materials[0], sku: "036000291452" };
	const ean = { ...materials[1], supplierCode: "0036000291452" };
	expect(scannedMaterials([upc, ean], [{ rawValue: ean.supplierCode, format: "ean_13" }])).toEqual([
		upc,
		ean,
	]);
	expect(scannedMaterials([upc, ean], [{ rawValue: upc.sku, format: "upc_a" }])).toEqual([
		upc,
		ean,
	]);
	expect(scannedMaterials([upc, ean], [code(ean.supplierCode)])).toEqual([ean]);
});
