/**
 * An order's material lines: checked, priced, saved, logged, and taking stock as the order's status
 * says. Shared by the order form (through `orders.saving`, `saveOrderMaterials()`) and the engineer
 * portal, so both do it the same way.
 */
import { and, asc, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { type OrderStatus } from "#lib/models.ts";
import type { OrderMutation } from "#lib/orders/extensions.ts";
import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { idsInTenant, inTenant, requireTenant, sameTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { insertBatches, insertRows } from "#lib/server/db/parameters.ts";
import { type Problem } from "#lib/server/refused.ts";

import { fitsUnit, roundQuantity } from "../model.ts";
import { lineLocation, material, orderLine, stockLocation, stockMovement } from "./schema.ts";
import { moveOrderStock, OrderStockShortage } from "./stock.ts";

export interface LineInput {
	materialId: number;
	/** In the material's unit. */
	quantity: number;
	/** The place it's taken from; the warehouse if none. */
	locationId?: number | null;
}

/** A problem with one of the submitted lines, by its index. */
export interface LineProblem {
	line: number;
	field: "materialId" | "quantity" | "locationId";
	message: string;
}

/** Checks that the lines' materials and places are the current tenant's and fit their units. */
export async function checkLines(
	lines: LineInput[],
	tx: Transaction | typeof db = db,
): Promise<LineProblem[]> {
	if (!lines.length) return [];
	const materials = await tx
		.select({ id: material.id, unit: material.unit })
		.from(material)
		.where(
			idsInTenant(
				material,
				lines.map((line) => line.materialId),
			),
		);
	const units = new Map(materials.map((row) => [row.id, row.unit]));
	const named = lines.flatMap(({ locationId }) => (locationId ? [locationId] : []));
	const places = new Set(
		named.length
			? (
					await tx
						.select({ id: stockLocation.id })
						.from(stockLocation)
						.where(idsInTenant(stockLocation, named))
				).map(({ id }) => id)
			: [],
	);
	const problems: LineProblem[] = [];
	lines.forEach((line, index) => {
		const unit = units.get(line.materialId);
		if (!unit) {
			problems.push({ line: index, field: "materialId", message: m.materials_order_unknown() });
		} else if (!fitsUnit(line.quantity, unit)) {
			problems.push({ line: index, field: "quantity", message: m.materials_order_whole_pieces() });
		} else if (line.locationId && !places.has(line.locationId)) {
			problems.push({ line: index, field: "locationId", message: m.materials_place_not_found() });
		}
	});
	return problems;
}

/** Joins an order's line to the place it's taken from, if that isn't the warehouse. */
export const ofLine = () =>
	and(eq(lineLocation.lineId, orderLine.id), sameTenant(lineLocation, orderLine));

/** One of the tenant's orders' lines as stored, in the order they were added. */
const linesOf = (tx: Transaction, orderId: number) =>
	tx
		.select({
			materialId: orderLine.materialId,
			quantity: orderLine.quantity,
			unitPrice: orderLine.unitPrice,
			locationId: lineLocation.locationId,
		})
		.from(orderLine)
		.leftJoin(lineLocation, ofLine())
		.where(and(eq(orderLine.orderId, orderId), inTenant(orderLine)))
		.orderBy(asc(orderLine.id));

/**
 * Logs the changes to an order's lines, against the order: a material added (`created`), removed
 * (`deleted`) or its quantity changed (`updated`). Lines are replaced on every save, so they're
 * told apart by material (the subject's id), with their quantities added up, like their stock.
 *
 * Lines that were split, joined or put in another order, so that no quantity changed, are logged as
 * one entry with those lines before and after (each line is rounded, so a split can change the
 * amount), about the material of the first line that differs.
 */
export async function recordOrderLines(
	tx: Transaction,
	order: Subject,
	before: readonly LineInput[],
	after: readonly LineInput[],
) {
	const total = (lines: readonly LineInput[]) => {
		const totals = new Map<number, number>();
		for (const line of lines) {
			totals.set(
				line.materialId,
				roundQuantity((totals.get(line.materialId) ?? 0) + line.quantity),
			);
		}
		return totals;
	};
	const [was, is] = [total(before), total(after)];
	const changed = [...new Set([...was.keys(), ...is.keys()])].filter(
		(id) => was.get(id) !== is.get(id),
	);
	const rest = (lines: readonly LineInput[]) =>
		lines.filter((line) => was.get(line.materialId) === is.get(line.materialId));
	const [had, has] = [rest(before), rest(after)];
	const moved = Array.from({ length: Math.max(had.length, has.length) }, (_, i) => i).find(
		(i) =>
			had[i]?.materialId !== has[i]?.materialId ||
			had[i]?.quantity !== has[i]?.quantity ||
			(had[i]?.locationId ?? null) !== (has[i]?.locationId ?? null),
	);
	const arranged = moved === undefined ? [] : [...had, ...has].map((line) => line.materialId);
	const named = [...new Set([...changed, ...arranged])];
	if (!named.length) return;

	const names = new Map(
		(
			await tx
				.select({ id: material.id, name: material.name })
				.from(material)
				.where(idsInTenant(material, named))
		).map((row) => [row.id, row.name]),
	);
	const nameOf = (id: number) => names.get(id) ?? `#${id}`;
	for (const id of changed) {
		const [quantity, now] = [was.get(id), is.get(id)];
		await recordActivity(tx, {
			action: quantity === undefined ? "created" : now === undefined ? "deleted" : "updated",
			subject: { type: "order_line", id, label: nameOf(id) },
			parent: order,
			before: { quantity: quantity ?? null },
			after: { quantity: now ?? null },
		});
	}
	if (moved !== undefined) {
		const { materialId: id } = has[moved] ?? had[moved];
		const listed = (lines: readonly LineInput[]) =>
			lines.map(({ materialId, quantity, locationId }) => ({
				...(locationId ? { locationId } : {}),
				// Two materials may have the same name.
				id: materialId,
				material: nameOf(materialId),
				quantity,
			}));
		await recordActivity(tx, {
			action: "updated",
			subject: { type: "order_line", id, label: nameOf(id) },
			parent: order,
			before: { lines: listed(had) },
			after: { lines: listed(has) },
		});
	}
}

/**
 * Replaces one of the tenant's orders' lines with `lines` (checked with `checkLines`) and takes or
 * returns stock for them as its `status` says (see `moveOrderStock`). Lines keep the price they
 * were quoted at; new materials get today's price. Logs the lines that changed against the order
 * (`recordOrderLines`). Call it in the transaction that saves the order. Throws an
 * `OrderStockShortage` if there isn't enough of a material.
 */
export async function saveLines(
	tx: Transaction,
	order: { id: number; number: string },
	status: OrderStatus,
	lines: LineInput[],
	initialPrices?: ReadonlyMap<number, number>,
) {
	const { organizationId } = requireTenant();
	const before = await linesOf(tx, order.id);
	await tx.delete(orderLine).where(and(eq(orderLine.orderId, order.id), inTenant(orderLine)));

	if (lines.length) {
		const quoted = new Map(before.map((line) => [line.materialId, line.unitPrice]));
		const prices = new Map(
			(
				await tx
					.select({ id: material.id, unitPrice: material.unitPrice })
					.from(material)
					.where(
						idsInTenant(
							material,
							lines.map((line) => line.materialId),
						),
					)
			).map((row) => [row.id, row.unitPrice]),
		);
		const rows = lines.map((line) => ({
			organizationId,
			orderId: order.id,
			materialId: line.materialId,
			quantity: line.quantity,
			unitPrice:
				quoted.get(line.materialId) ??
				initialPrices?.get(line.materialId) ??
				prices.get(line.materialId) ??
				0,
		}));
		const added: { id: number }[] = [];
		for (const batch of insertBatches(orderLine, rows)) {
			added.push(...(await tx.insert(orderLine).values(batch).returning({ id: orderLine.id })));
		}
		// Numbered as they were given, whatever order the database answers them in.
		added.sort((a, b) => a.id - b.id);
		await insertRows(
			tx,
			lineLocation,
			lines.flatMap(({ locationId }, i) =>
				locationId ? [{ organizationId, lineId: added[i].id, locationId }] : [],
			),
		);
	}

	// In the order of the lines it had, like their stock.
	const lineOrder = [...before, ...lines].map((line) => line.materialId);
	await moveOrderStock(tx, order, { status, lines }, null, lineOrder);
	const subject = orderSubject(order);
	await recordOrderLines(tx, subject, before, lines);
}

/** Where the materials' part of the order form is, from the form's root. */
const formPath = ["modules", "materials"];

/**
 * The materials module's part of saving an order (`orders.saving`): from the order form, its
 * lines (validated by the form with `form-parts/orders.form.ts`, none when the form had no line
 * inputs; here checked against the tenant's materials, saved and logged); for every change, the stock that follows its status (taken
 * or returned as the stock ledger says it holds, see `moveOrderStock`); for a deletion, what it
 * held back into stock, its movements no longer referring to it. Answers the problems with the
 * lines, or a shortage of stock, on the form's field where there is one.
 */
export async function saveOrderMaterials(change: OrderMutation): Promise<Problem[] | undefined> {
	const { tx, order } = change;
	let submitted: LineInput[] | undefined;
	try {
		if ("form" in change) {
			submitted = change.form.materials?.lines ?? [];
			const problems = await checkLines(submitted, tx);
			if (problems.length) {
				return problems.map(({ line, field, message }) => ({
					path: [...formPath, "lines", line, field],
					message,
				}));
			}
			await saveLines(tx, order, change.status, submitted);
			return undefined;
		}
		if (change.kind !== "delete") {
			await moveOrderStock(tx, order, {
				status: change.status,
				lines: await linesOf(tx, order.id),
			});
			return undefined;
		}
	} catch (error) {
		if (!(error instanceof OrderStockShortage)) throw error;
		const line =
			submitted?.findLastIndex(
				(each) =>
					each.materialId === error.materialId && (each.locationId ?? null) === error.locationId,
			) ?? -1;
		const path = line >= 0 ? [...formPath, "lines", line, "quantity"] : undefined;
		return [{ path, message: error.message }];
	}

	// Being deleted: what it held goes back into stock. The stock history keeps the order's number,
	// but no longer refers to the order itself. The note is stored, in the language of whoever
	// deletes it.
	const lines = await linesOf(tx, order.id);
	await moveOrderStock(tx, order, { status: null, lines }, m.materials_stock_note_order_deleted());
	await tx
		.update(stockMovement)
		.set({ orderId: null })
		.where(and(eq(stockMovement.orderId, order.id), inTenant(stockMovement)));
	return undefined;
}
