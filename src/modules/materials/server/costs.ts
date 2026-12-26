/**
 * What orders' materials cost: the materials module's answer to `orders.costs` (see
 * `#lib/orders/extensions.ts`), which `priceOrders()` adds to every order's price.
 */
import { and, asc, sql } from "drizzle-orm";

import { lineAmount } from "#lib/amounts.ts";
import type { OrderCost, OrderFacts } from "#lib/orders/extensions.ts";
import { lineAmountSql } from "#lib/server/amounts.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";

import { formatQuantity } from "../display.ts";
import { loosePart, material, orderLine } from "./schema.ts";

/** The current tenant's order lines added up per order, of the orders with these ids. */
const totalsOf = (ids: number[]) =>
	db
		.select({
			orderId: orderLine.orderId,
			total: sql<number>`sum(${lineAmountSql(orderLine.quantity, orderLine.unitPrice)})`,
		})
		.from(orderLine)
		.where(and(inTenant(orderLine), inList(orderLine.orderId, ids)))
		.groupBy(orderLine.orderId);

/** The current tenant's order lines of the orders with these ids, with their materials. */
const linesOf = (ids: number[]) =>
	db
		.select({
			id: orderLine.id,
			orderId: orderLine.orderId,
			materialId: orderLine.materialId,
			quantity: orderLine.quantity,
			unitPrice: orderLine.unitPrice,
			sku: material.sku,
			name: material.name,
			unit: material.unit,
		})
		.from(orderLine)
		.innerJoin(...tenantJoin(material, orderLine.materialId))
		.where(and(inTenant(orderLine), inList(orderLine.orderId, ids)))
		.orderBy(asc(orderLine.id));

/** The parts outside the catalogue on the orders with these ids. */
const loosePartsOf = (ids: number[]) =>
	db
		.select()
		.from(loosePart)
		.where(and(inTenant(loosePart), inList(loosePart.orderId, ids)))
		.orderBy(asc(loosePart.id));

/** What one comes to: nothing until it has a price. */
const looseAmount = (part: { quantity: number; unitPrice: number | null }) =>
	part.unitPrice === null ? 0 : lineAmount(part.quantity, part.unitPrice);

/**
 * The materials of each of `orders` as a cost: their lines' total (nothing for an order without
 * lines) and that of the parts outside the catalogue, open while one of those has no price; with
 * `items` the lines themselves, linking to their materials.
 */
export async function materialCosts({
	orders,
	items,
}: {
	orders: OrderFacts[];
	items: boolean;
}): Promise<Map<number, OrderCost>> {
	const ids = orders.map((order) => order.id);
	const [totals, lines, loose] = await Promise.all([
		totalsOf(ids),
		items ? linesOf(ids) : [],
		loosePartsOf(ids),
	]);
	const totalOf = new Map(totals.map((row) => [row.orderId, row.total]));
	const linesByOrder = Map.groupBy(lines, (line) => line.orderId);
	const looseByOrder = Map.groupBy(loose, (part) => part.orderId);
	return new Map(
		ids.map((id) => {
			const parts = looseByOrder.get(id) ?? [];
			const cost: OrderCost = {
				label: m.materials_cost_label(),
				amount: parts.reduce((sum, part) => sum + looseAmount(part), totalOf.get(id) ?? 0),
			};
			const unpriced = parts.filter((part) => part.unitPrice === null);
			if (unpriced.length) {
				cost.open = m.materials_loose_unpriced({
					parts: unpriced.map((part) => part.name).join(", "),
				});
			}
			if (items) {
				cost.empty = m.materials_order_no_lines();
				cost.items = (linesByOrder.get(id) ?? []).map((line) => ({
					key: String(line.id),
					label: line.name,
					detail: line.sku,
					subject: { type: "material", id: String(line.materialId), label: line.sku },
					quantity: formatQuantity(line.quantity, line.unit),
					unitPrice: line.unitPrice,
					amount: lineAmount(line.quantity, line.unitPrice),
				}));
				cost.items.push(
					...parts.map((part) => ({
						key: `loose:${part.id}`,
						label: part.name,
						detail: m.materials_loose_detail(),
						quantity: formatQuantity(part.quantity, part.unit),
						unitPrice: part.unitPrice,
						amount: looseAmount(part),
					})),
				);
			}
			return [id, cost];
		}),
	);
}
