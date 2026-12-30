import fc from "fast-check";
import { expect, test } from "vite-plus/test";

import { addSuggested, cartDetails, filterProducts, withQuantity } from "../../../customer/cart.ts";
import { cartTotal, maxQuantity, type CartLine } from "../../../model.ts";

const spring = {
	id: 1,
	categoryId: 1,
	sku: "SD-001",
	name: "Spring",
	price: 125,
	stock: 99,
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

test("edits and checklist links keep one line per product and agree with the checkout total", () => {
	const products = [spring, cable];
	const edit = fc.tuple(
		fc.integer({ min: 1, max: 2 }),
		fc.oneof(
			fc.constant("link" as const),
			fc.constant(0),
			fc.integer({ min: 1, max: maxQuantity }),
		),
	);
	const readd: [number, number | "link"][] = [
		[1, maxQuantity],
		[1, "link"],
		[2, 1],
		[1, 0],
		[1, "link"],
	];
	fc.assert(
		fc.property(fc.array(edit, { minLength: 1, maxLength: 25 }), (edits) => {
			let cart: CartLine[] = [];
			const quantities = new Map<number, number>();
			for (const [id, value] of edits) {
				if (value === "link") {
					cart = addSuggested(
						cart,
						products.find((product) => product.id === id),
					);
					if (!quantities.has(id)) quantities.set(id, 1);
				} else {
					cart = withQuantity(cart, id, value);
					if (value === 0) quantities.delete(id);
					else quantities.set(id, value);
				}
			}
			expect(cart).toEqual(
				[...quantities].map(([productId, quantity]) => ({ productId, quantity })),
			);
			const { count, total } = cartDetails(cart, products);
			expect(count).toBe([...quantities.values()].reduce((sum, n) => sum + n, 0));
			expect(total).toBe(cartTotal(cart, products));
		}),
		{ examples: [[readd]] },
	);
});
