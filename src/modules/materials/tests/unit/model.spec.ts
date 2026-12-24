import { describe, expect, test } from "vite-plus/test";

import { orderStatuses } from "#lib/models.ts";
import { fitsUnit, holdsStock, linePrices, quantityStep } from "#modules/materials/model.ts";

test("orders hold stock from scheduled on, but not before they're accepted, as a quote or once cancelled", () => {
	expect(orderStatuses.filter((status) => !holdsStock(status))).toEqual([
		"awaiting_acceptance",
		"quote",
		"cancelled",
	]);
	expect(holdsStock("scheduled")).toBe(true);
	expect(holdsStock("invoiced")).toBe(true);
});

describe("quantities", () => {
	test("pieces are counted whole", () => {
		expect(quantityStep("pcs")).toBe(1);
		expect(fitsUnit(3, "pcs")).toBe(true);
		expect(fitsUnit(2.5, "pcs")).toBe(false);
	});

	test.each(["m", "kg", "l"] as const)("%s is counted to two decimals", (unit) => {
		expect(quantityStep(unit)).toBe(0.01);
		expect(fitsUnit(2.5, unit)).toBe(true);
		// Not exactly representable, but two decimals all the same.
		expect(fitsUnit(2.55, unit)).toBe(true);
		expect(fitsUnit(0.07, unit)).toBe(true);
		expect(fitsUnit(2.125, unit)).toBe(false);
	});
});

describe("linePrices", () => {
	const stored = [
		{ id: 1, materialId: 7, quantity: 1, locationId: null, unitPrice: 1000 },
		{ id: 2, materialId: 7, quantity: 1, locationId: null, unitPrice: 2000 },
		{ id: 3, materialId: 8, quantity: 4, locationId: null, unitPrice: 300 },
	];
	const prices = (lines: Parameters<typeof linePrices>[0]) => linePrices(lines, stored, () => 99);
	const seven = { materialId: 7, quantity: 1 };

	test("a line keeps its own price, whichever others go or change", () => {
		expect(prices(stored)).toEqual([1000, 2000, 300]);
		expect(prices([{ ...seven, id: 2 }])).toEqual([2000]);
		expect(
			prices([
				{ ...seven, id: 2, quantity: 5 },
				{ ...seven, id: 1 },
			]),
		).toEqual([2000, 1000]);
	});

	test("lines that name none are the order's in turn, the same ones first", () => {
		expect(prices([seven, seven])).toEqual([1000, 2000]);
		expect(prices([{ ...seven, quantity: 3 }, seven])).toEqual([2000, 1000]);
	});

	test("a line now of another material, or naming a line it isn't, gets that material's price", () => {
		expect(prices([{ id: 1, materialId: 8, quantity: 1 }])).toEqual([300]);
		expect(prices([{ id: 3, materialId: 9, quantity: 1 }])).toEqual([99]);
		expect(
			prices([
				{ id: 1, materialId: 9, quantity: 1 },
				{ ...seven, id: 2 },
			]),
		).toEqual([99, 2000]);
	});
});
