/**
 * The stock ledger (`stock_movement`): `material.stock` is the cached balance of a material's
 * movements, and `moveStock` is the only thing that changes it.
 */
import { and, eq, sql, type SQLWrapper } from "drizzle-orm";

import { formatNumber } from "#lib/i18n/index.ts";
import { type OrderStatus } from "#lib/models.ts";
import { idInTenant, inTenant, requireTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { materialLabels } from "../labels.ts";
import {
	holdsStock,
	lowStockThresholds,
	type MaterialUnit,
	materialUnits,
	roundQuantity,
	type StockLevel,
	type StockMovementKind,
} from "../model.ts";
import { atLocation, findPlace, stockAt } from "./places.ts";
import { material, movementLocation, stockMovement } from "./schema.ts";

/**
 * A material's stock level in SQL, as `stockLevel()` works it out (with the same thresholds), to
 * filter and sort by in the database, e.g. `stockLevelSql(material.stock, material.unit)`.
 */
export function stockLevelSql(stock: SQLWrapper, unit: SQLWrapper) {
	const thresholds = materialUnits.map(
		(each) => sql`when ${each} then ${lowStockThresholds[each]}`,
	);
	const threshold = sql`(case ${unit} ${sql.join(thresholds, sql` `)} end)`;
	const [out, low, inStock]: StockLevel[] = ["out", "low", "in_stock"];
	return sql<StockLevel>`(case when ${stock} <= 0 then ${out} when ${stock} < ${threshold} then ${low} else ${inStock} end)`;
}

/**
 * The message of a shortage of `material`: only `quantity` in stock.
 */
const shortage = (quantity: number, material: { name: string; unit: MaterialUnit }) =>
	m.materials_stock_shortage({
		quantity: formatNumber(quantity),
		unit: materialLabels.label("materialUnitSymbol", material.unit),
		material: material.name,
	});

/**
 * A material whose stock is too low for a movement, with the stock it does have: a refusal, which
 * a caller that knows more (the order's line, the shop's product) may say better.
 */
export class StockShortage extends Refused {
	constructor(
		readonly material: { id: number; sku: string; name: string; unit: MaterialUnit; stock: number },
	) {
		super(shortage(material.stock, material));
	}
}

export interface Movement {
	materialId: number;
	/** In the material's unit: positive adds to the stock, negative takes from it. */
	quantity: number;
	kind: StockMovementKind;
	/** The order (and its number) whose lines take or return the stock. */
	orderId?: number | null;
	orderNumber?: string | null;
	note?: string | null;
	/** The place it's about; the warehouse if none. */
	locationId?: number | null;
}

/**
 * Changes a material of the current tenant's stock by `movement.quantity`: records the movement
 * (by the signed-in user) and updates the cached balance. Call it inside the `db.transaction` that
 * makes the change causing it (e.g. saving an order's lines), so they're stored together or not at
 * all. Throws a `StockShortage` if the stock at its place would go below zero, and a 404 for a
 * material of another tenant. A zero quantity changes nothing. Returns the material with its new stock.
 */
export async function moveStock(tx: Transaction, { locationId = null, ...movement }: Movement) {
	const { organizationId, user } = requireTenant();
	const found = await stockItem(tx, movement.materialId);
	const quantity = roundQuantity(movement.quantity);
	if (quantity === 0) return found;
	const stock = roundQuantity(found.stock + quantity);
	if (quantity < 0) {
		const short = await shortageAt(tx, found, locationId, -quantity);
		if (short) throw new StockShortage(short);
	}

	const [{ id }] = await tx
		.insert(stockMovement)
		.values({ ...movement, quantity, organizationId, userId: user.id })
		.returning({ id: stockMovement.id });
	if (locationId) {
		await tx.insert(movementLocation).values({ organizationId, movementId: id, locationId });
	}
	await tx.update(material).set({ stock }).where(idInTenant(material, found.id));
	return { ...found, stock };
}

async function stockItem(tx: Transaction, id: number) {
	return orNotFound(
		await tx.query.material.findFirst({
			columns: { id: true, sku: true, name: true, unit: true, stock: true },
			where: idInTenant(material, id),
		}),
		m.materials_not_found(),
	);
}

async function shortageAt(
	tx: Transaction,
	found: Awaited<ReturnType<typeof stockItem>>,
	locationId: number | null,
	needed: number,
) {
	const there = await stockAt(tx, found, locationId);
	return roundQuantity(there - needed) < 0 ? { ...found, stock: there } : undefined;
}

/** Read the same ledger and place balances as moveOrderStock. Never take stock
 * to test availability, and never count the order's own reservation twice. */
export async function orderShortages(tx: Transaction, orderId: number, after: OrderStock) {
	const held = await heldByOrder(tx, orderId);
	const messages: string[] = [];
	for (const { materialId, locationId, quantity } of stockChanges(held, heldLines(after))) {
		if (quantity <= 0) continue;
		const short = await shortageAt(tx, await stockItem(tx, materialId), locationId, quantity);
		if (!short) continue;
		const taken =
			held.find((line) => line.materialId === materialId && line.locationId === locationId)
				?.quantity ?? 0;
		messages.push(shortage(roundQuantity(short.stock + taken), short));
	}
	return messages;
}

/** Moves `quantity` of a material from one place to another, in `tx`; the warehouse if none. */
export async function transferStock(
	tx: Transaction,
	{
		materialId,
		from,
		to,
		...movement
	}: {
		materialId: number;
		from: number | null;
		to: number | null;
		quantity: number;
		note: string | null;
	},
) {
	const { quantity, note } = movement;
	if (from) await findPlace(tx, from);
	const moved = { materialId, kind: "transfer" as const, note };
	await moveStock(tx, { ...moved, locationId: from, quantity: -quantity });
	return moveStock(tx, { ...moved, locationId: to, quantity });
}

/**
 * How much more of each material `after` takes than `before` from each place (e.g. an order's
 * lines before and after an edit): positive to consume, negative to return. Those whose total
 * stays the same are left out.
 */
export function stockChanges(before: readonly StockLine[], after: readonly StockLine[]) {
	const changes = new Map<string, Required<StockLine>>();
	const add = ({ materialId, locationId = null }: StockLine, quantity: number) => {
		const key = `${materialId}@${locationId}`;
		const sum = roundQuantity((changes.get(key)?.quantity ?? 0) + quantity);
		changes.set(key, { materialId, locationId, quantity: sum });
	};
	for (const line of before) add(line, -line.quantity);
	for (const line of after) add(line, line.quantity);
	return [...changes.values()].filter(({ quantity }) => quantity !== 0);
}

/** So much of a material, from a place (the warehouse if none). */
export interface StockLine {
	materialId: number;
	quantity: number;
	locationId?: number | null;
}

/**
 * An order's status and material lines, which decide what it holds of the stock. A status of
 * `null` is an order being deleted.
 */
export interface OrderStock {
	status: OrderStatus | null;
	lines: StockLine[];
}

/**
 * The lines of an order that hold stock: all of them while its status holds stock (see
 * `holdsStock`), none while it's a quote, once it's cancelled, or while it's being deleted.
 */
export const heldLines = (order: OrderStock) =>
	order.status && holdsStock(order.status) ? order.lines : [];

/** An order that needs more of a material than is in stock, with what it can have: a refusal. */
export class OrderStockShortage extends Refused {
	constructor(
		readonly materialId: number,
		/** The stock, plus what the order already held of it. */
		readonly available: number,
		readonly locationId: number | null,
		material: { name: string; unit: MaterialUnit },
	) {
		super(shortage(available, material));
	}
}

/**
 * What one of the tenant's orders holds of each material from each place, as its stock movements
 * say: what it took less what it gave back. Those it holds none of are left out.
 */
async function heldByOrder(tx: Transaction, orderId: number) {
	const rows = await tx
		.select({
			materialId: stockMovement.materialId,
			locationId: movementLocation.locationId,
			quantity: sql<number>`-sum(${stockMovement.quantity})`,
		})
		.from(stockMovement)
		.leftJoin(movementLocation, atLocation())
		.where(and(eq(stockMovement.orderId, orderId), inTenant(stockMovement)))
		.groupBy(stockMovement.materialId, movementLocation.locationId)
		.orderBy(sql`min(${stockMovement.id})`);
	return rows
		.map((row) => ({ ...row, quantity: roundQuantity(row.quantity) }))
		.filter((row) => row.quantity !== 0);
}

/**
 * Takes or returns stock for an order whose status or lines changed, or that is being deleted
 * (its status `null`): the difference between what it holds as the stock ledger says
 * (`heldByOrder`) and what it should hold now (see `heldLines`), recorded with the order. So
 * scheduling a quote takes its materials, cancelling an order returns them, deleting it returns
 * what it took, and an order whose status changed while the tenant had materials switched off is
 * put right. What it returns goes first, then what it takes, each in the order of `lineOrder`
 * (material ids, by default the lines'), then the new materials'. Call it in the transaction that changes the order. Throws an
 * `OrderStockShortage` if there isn't enough of a material.
 */
export async function moveOrderStock(
	tx: Transaction,
	order: { id: number; number: string },
	after: OrderStock,
	note: string | null = null,
	lineOrder: number[] = after.lines.map((line) => line.materialId),
) {
	const rank = (materialId: number) => {
		const index = lineOrder.indexOf(materialId);
		return index < 0 ? lineOrder.length : index;
	};
	const held = (await heldByOrder(tx, order.id)).toSorted(
		(a, b) => rank(a.materialId) - rank(b.materialId),
	);
	const changes = stockChanges(held, heldLines(after));
	// What comes back first, so a line that moves to another place or shrinks never lacks it.
	for (const { materialId, locationId, quantity: change } of [
		...changes.filter(({ quantity }) => quantity < 0),
		...changes.filter(({ quantity }) => quantity > 0),
	]) {
		try {
			await moveStock(tx, {
				materialId,
				locationId,
				quantity: -change,
				kind: change > 0 ? "consumption" : "return",
				orderId: order.id,
				orderNumber: order.number,
				note,
			});
		} catch (error) {
			if (!(error instanceof StockShortage)) throw error;
			const taken =
				held.find((line) => line.materialId === materialId && line.locationId === locationId)
					?.quantity ?? 0;
			throw new OrderStockShortage(
				materialId,
				roundQuantity(error.material.stock + taken),
				locationId,
				error.material,
			);
		}
	}
}

/**
 * Movements (newest first) with the stock right after each, counted back from the current stock.
 */
export function withBalances<T extends { quantity: number }>(movements: T[], stock: number) {
	let balance = stock;
	return movements.map((movement) => {
		const row = { ...movement, balance: roundQuantity(balance) };
		balance -= movement.quantity;
		return row;
	});
}
