import { expect, test } from "vite-plus/test";

import { addSuggested, cartDetails, filterProducts, withQuantity } from "../../../client/cart.ts";

const spring = {
	id: 1,
	categoryId: 1,
	sku: "SD-001",
	name: "Spring",
	price: 125,
	creditEligible: true,
	onRequest: false,
	availability: "low" as const,
};
const cable = { ...spring, id: 2, sku: "LV-002", name: "Cable", categoryId: 2, price: 240 };

test("a checklist link adds only a missing, available product payable with credit", () => {
	const lines = addSuggested([], spring);
	expect(lines).toEqual([{ productId: 1, quantity: 1 }]);
	const edited = withQuantity(lines, 1, 3);
	for (const product of [
		spring,
		undefined,
		{ ...cable, availability: "on_request" as const },
		{ ...cable, creditEligible: false },
		{ ...cable, onRequest: true },
	]) {
		expect(addSuggested(edited, product)).toEqual([{ productId: 1, quantity: 3 }]);
	}
});

test("the cart keeps insertion order and counts only products still in the catalogue", () => {
	let cart = withQuantity([], 2, 2);
	cart = withQuantity(cart, 1, 1);
	cart = withQuantity(cart, 2, 3);
	expect(cartDetails(cart, [spring, cable])).toEqual({
		lines: [
			{ product: cable, quantity: 3 },
			{ product: spring, quantity: 1 },
		],
		count: 4,
		total: 845,
	});
	expect(cartDetails(cart, [spring])).toEqual({
		lines: [{ product: spring, quantity: 1 }],
		count: 1,
		total: 125,
	});
	expect(withQuantity(cart, 2, 0)).toEqual([{ productId: 1, quantity: 1 }]);
});

test("a category narrows a search by part of an article number or name", () => {
	const products = [spring, cable];
	expect(filterProducts(products, null, " lv-00 ")).toEqual([cable]);
	expect(filterProducts(products, 1, "LV-00")).toEqual([]);
	expect(filterProducts(products, 1, "RING")).toEqual([spring]);
	expect(filterProducts(products, null, " ")).toEqual(products);
});
