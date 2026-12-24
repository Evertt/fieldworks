/**
 * An order's material lines, for the modules that require materials: adding a material to one of
 * the tenant's orders (the parts shop's "Add to order" on a checklist's rejected point), through
 * the same code as the order form and the engineer portal (`changeLines()`:
 * checked, priced, logged against the order, taking stock as its status says), and refreshing the
 * modules' cards on the order as its save does (`orders.committed`).
 */
import { and, gte, lt, sql } from "drizzle-orm";

import {
	doneOrderStatuses,
	isAwaitingAcceptance,
	isEditableOrder,
	type OrderStatus,
} from "#lib/models.ts";
import { orderCommitted, orderByNumber } from "#lib/orders/server/index.ts";
import { lineAmountSql } from "#lib/server/amounts.ts";
import { idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { order } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { roundQuantity } from "../model.ts";
import { changeLines, checkLines } from "../server/lines.ts";
import { material, orderLine } from "../server/schema.ts";

/**
 * Whether an order in `status` can take material lines: not invoiced, cancelled or waiting for
 * acceptance (which changes it only by accepting or rejecting it).
 */
export const canTakeLines = (status: OrderStatus) =>
	isEditableOrder(status) && status !== "cancelled" && !isAwaitingAcceptance(status);

/**
 * Adds `quantity` of the tenant's material `materialId` to the tenant's order `number` in `tx`
 * (to the line it has of it already, if any). A 404 for an order or a material of another tenant;
 * refused (`Refused`) for an order that can't be changed (invoiced, cancelled or not accepted
 * yet), for part of a piece, and when its status takes stock that isn't there. Once `tx` has
 * committed, the modules refresh their cards on the order (`orderCommitted()`); the caller
 * refreshes core's (`getOrder`), as the order form does.
 */
export async function addOrderLine(
	tx: Transaction,
	number: string,
	materialId: number,
	quantity: number,
) {
	const found = await orderByNumber(
		number,
		{ id: order.id, number: order.number, status: order.status },
		tx,
	);
	if (!canTakeLines(found.status)) throw new Refused(m.materials_order_unchangeable({ number }));
	orNotFound(
		await tx.select({ id: material.id }).from(material).where(idInTenant(material, materialId)),
		m.materials_order_unknown(),
	);
	await changeLines(tx, found, (before) => {
		const line = before.find((each) => each.materialId === materialId && !each.locationId);
		if (!line) return [...before, { materialId, quantity }];
		const more = { ...line, quantity: roundQuantity(line.quantity + quantity) };
		return before.map((each) => (each === line ? more : each));
	});
	orderCommitted({ number: found.number });
}

/** A material on a quotation, at the price it's offered for. */
interface QuotedMaterial {
	materialId: number;
	quantity: number;
	unitPrice: number;
}

/** Refuses a quotation's materials that aren't the tenant's or don't fit their units. */
export async function checkQuotedMaterials(tx: Transaction, lines: readonly QuotedMaterial[]) {
	await checkLines(tx, lines, null);
}

/** Puts an accepted quotation's materials on the order made for it, checked again, at their prices. */
export const applyQuotedMaterials = (
	tx: Transaction,
	order: { id: number; number: string },
	lines: readonly QuotedMaterial[],
) =>
	changeLines(tx, { ...order, status: "quote" }, lines, {
		prices: new Map(lines.map((line) => [line.materialId, line.unitPrice])),
	});

/**
 * What each of the tenant's materials brought in on the orders completed from `from` until `until`:
 * how much of it was used and for how much (in cents, before the orders' own adjustments).
 */
export const materialTurnover = (from: Temporal.Instant, until: Temporal.Instant) =>
	db
		.select({
			materialId: orderLine.materialId,
			used: sql<number>`round(sum(${orderLine.quantity}),2)`.mapWith(Number),
			turnover: sql<number>`sum(${lineAmountSql(orderLine.quantity, orderLine.unitPrice)})`.mapWith(
				Number,
			),
			orders: sql<number>`count(distinct ${orderLine.orderId})`.mapWith(Number),
		})
		.from(orderLine)
		.innerJoin(...tenantJoin(order, orderLine.orderId))
		.where(
			and(
				inTenant(orderLine),
				inList(order.status, doneOrderStatuses),
				gte(order.completedAt, from),
				lt(order.completedAt, until),
			),
		)
		.groupBy(orderLine.materialId);
