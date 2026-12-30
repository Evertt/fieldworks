import { expect, test } from "vite-plus/test";

import { labelMatches, labelValues } from "#lib/components/label-values.ts";

const door = { id: 17, name: "Door 17", serial: "D-00017", model: "RD-3" };
const other = { id: 18, name: "Door 18", serial: "D-00O17", model: "RD-3" };
const parts = [
	{ id: 1, name: "Seal", article: "MAT-0123", supplierCode: "AB-0045" },
	{ id: 2, name: "Roller", article: "MAT-0124", supplierCode: "AZ-0045" },
];

test("keep leading zeros, punctuation and separate values from a Dutch or English label", () => {
	const values = labelValues(["Serienummer:", "D.00017", "Model RD 3", "Artikelnummer: AB-0045"]);
	expect(values).toEqual([
		{ field: "serial", value: "D.00017" },
		{ field: "model", value: "RD 3" },
		{ field: "article", value: "AB-0045" },
	]);
	expect(labelValues(["S/N: D.00017", "Type: RD 3", "Part no. AB-0045"])).toEqual(values);
	expect(labelMatches(parts, values).map(({ entry }) => entry.id)).toEqual([1]);
});

test("show both readings of a possible letter O, with the original code first", () => {
	expect(labelMatches([other, door], labelValues(["Serial number D-00017"]))).toEqual([
		{ entry: door, strength: 2 },
		{ entry: other, strength: 1 },
	]);
	expect(labelMatches([door], labelValues(["S/N: D-9999", "Model RD-3"]))).toEqual([]);
	expect(labelMatches([door], labelValues(["S/N: D-00O17"]))).toEqual([
		{ entry: door, strength: 1 },
	]);
});

test("a partial code narrows only the supplied choices, and glare or an unknown part gives no match", () => {
	const partial = labelValues(["0045"]);
	expect(labelMatches(parts, partial).map(({ entry }) => entry.id)).toEqual([1, 2]);
	expect(labelMatches(parts.slice(0, 1), partial)).toHaveLength(1);
	expect(labelMatches(parts, labelValues(["P/N: ZZZ-8888"]))).toEqual([]);
	expect(labelValues(["", "  ", "SN:", "0", "////", "https://example.test/MAT-0123"])).toEqual([]);
});

test("separate columns and a single observation with several fields keep their labels", () => {
	const values = [
		{ field: "model", value: "RD-3" },
		{ field: "serial", value: "D-00017" },
	];
	expect(labelValues(["Model", "Serial number", "RD-3", "D-00017"])).toEqual(values);
	expect(labelValues(["Model: RD-3 S/N: D-00017"])).toEqual(values);
	expect(labelMatches(parts, labelValues(["Type AB-0045"])).map(({ entry }) => entry.id)).toEqual([
		1,
	]);
});
