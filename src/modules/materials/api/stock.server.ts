/**
 * The stock ledger's services for the modules that require materials (the parts shop): setting
 * stock aside for an order of their own, letting it go again, and taking in a delivery (purchasing), in the caller's transaction,
 * through `moveStock()` (the only thing that changes a material's stock). The movement's note says
 * whose it is, e.g. the shop order's number: its `order` columns are the core's orders'.
 */
import { eq } from "drizzle-orm";

import { recordActivity } from "#lib/server/activity/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { Refused } from "#lib/server/refused.ts";

import { fitsUnit, roundQuantity } from "../model.ts";
import { places, usablePlace } from "../server/places.ts";
import { stockLocation } from "../server/schema.ts";
import { moveStock, stockLevelSql, StockShortage } from "../server/stock.ts";

export { stockLevelSql, StockShortage };

/**
 * Takes `quantity` (in the material's unit, more than zero) of one of the tenant's materials out
 * of stock, set aside with `note`. Throws a `StockShortage` (with what is in stock) if there isn't
 * that much, and a 404 for another tenant's material.
 */
export const reserveStock = (tx: Transaction, materialId: number, quantity: number, note: string) =>
	moveStock(tx, { materialId, quantity: -quantity, kind: "reservation", note });

/** Puts `quantity` of a material set aside (`reserveStock()`) back into stock, with `note`. */
export const releaseStock = (tx: Transaction, materialId: number, quantity: number, note: string) =>
	moveStock(tx, { materialId, quantity, kind: "release", note });

/**
 * Adds a delivery of one of the tenant's materials to its stock at a place (the warehouse if none),
 * with `note`, and logs it as receiving stock by hand does. Refused for part of a piece, or a place
 * that's closed; a 404 for another tenant's material.
 */
export async function receiveDelivery(
	tx: Transaction,
	{
		note,
		...delivery
	}: { materialId: number; quantity: number; locationId: number | null; note: string },
) {
	await usablePlace(tx, delivery.locationId);
	const { id, sku, unit, stock } = await moveStock(tx, { ...delivery, kind: "receipt", note });
	if (!fitsUnit(delivery.quantity, unit)) throw new Refused(m.materials_whole_pieces());
	await recordActivity(tx, {
		action: "stock_received",
		subject: { type: "material", id, label: sku },
		before: { stock: roundQuantity(stock - delivery.quantity) },
		after: { stock },
		note,
	});
}

/** The tenant's places stock goes to, besides the warehouse. */
export const deliveryPlaces = () => places(eq(stockLocation.active, true));
