import { lineAmount } from "#lib/amounts.ts";

import { isOrderable, type CartLine, type CatalogueProduct, type ProductStock } from "../model.ts";

type Product = Pick<CatalogueProduct, "id" | "onRequest" | "creditEligible"> & {
	availability: ProductStock;
};

export const canAdd = (product: Product) =>
	isOrderable(product) && product.availability !== "on_request";

/** A checklist link offers one unit. Reloading it must leave the customer's choice alone. */
export function addSuggested(lines: CartLine[], product: Product | undefined) {
	if (!product || !canAdd(product) || lines.some((line) => line.productId === product.id))
		return lines;
	return withQuantity(lines, product.id, 1);
}

export function withQuantity(lines: readonly CartLine[], productId: number, quantity: number) {
	const next = [...lines];
	const index = next.findIndex((line) => line.productId === productId);
	if (quantity <= 0) {
		if (index >= 0) next.splice(index, 1);
	} else if (index >= 0) next[index] = { productId, quantity };
	else next.push({ productId, quantity });
	return next;
}

/** The current catalogue sets the prices. A product that has disappeared contributes nothing. */
export function cartDetails<T extends Pick<CatalogueProduct, "id" | "price">>(
	cart: readonly CartLine[],
	products: readonly T[],
) {
	const byId = new Map(products.map((product) => [product.id, product]));
	const lines = cart.flatMap(({ productId, quantity }) => {
		const product = byId.get(productId);
		return product ? [{ product, quantity }] : [];
	});
	return {
		lines,
		total: lines.reduce((sum, line) => sum + lineAmount(line.quantity, line.product.price), 0),
		count: lines.reduce((sum, line) => sum + line.quantity, 0),
	};
}

export function filterProducts<T extends { categoryId: number; name: string; sku: string }>(
	products: readonly T[],
	category: number | null,
	search: string,
) {
	const words = search.trim().toLowerCase();
	return products.filter(
		(product) =>
			(category === null || product.categoryId === category) &&
			(!words ||
				product.name.toLowerCase().includes(words) ||
				product.sku.toLowerCase().includes(words)),
	);
}
