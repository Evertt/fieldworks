/**
 * An order's material lines: read, checked, priced, saved, logged, and taking stock as the order's
 * status says, in one cycle (`changeLines()`) whoever changes them: the order form (through
 * `orders.saving`, `saveOrderMaterials()`), the engineer portal (`./field-lines.ts`) and the modules
 * that require materials (`../api/lines.server.ts`).
 */
import { and, asc, eq, isNull } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { MAX_QUANTITY } from "#lib/amounts.ts";
import { formatNumber } from "#lib/i18n/index.ts";
import { type OrderStatus } from "#lib/models.ts";
import type { OrderMutation } from "#lib/orders/extensions.ts";
import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { idsInTenant, inTenant, requireTenant, sameTenant } from "#lib/server/auth/index.ts";
import type { Runner, Transaction } from "#lib/server/db/index.ts";
import { insertBatches, insertRows } from "#lib/server/db/parameters.ts";
import { type Problem, Refused } from "#lib/server/refused.ts";

import { fitsUnit, linePrices, matchLines, roundQuantity } from "../model.ts";
import {
	lineLocation,
	loosePart,
	material,
	orderLine,
	stockLocation,
	stockMovement,
} from "./schema.ts";
import { moveOrderStock, OrderStockShortage } from "./stock.ts";

export interface LineInput {
	/** The line of the order it was, if it was one: it keeps its price. */
	id?: number | null;
	materialId: number;
	/** In the material's unit. */
	quantity: number;
	/** The place it's taken from; the warehouse if none. */
	locationId?: number | null;
}

/** A submitted line with its material's list price. */
interface CheckedLine extends LineInput {
	listPrice: number;
}

/** A line with its price, and the id it's stored under, if it was one of the order's. */
interface PricedLine extends LineInput {
	unitPrice: number;
}

/** Where the submitted lines are in the form, from its root; `null` for lines no field shows. */
type LinesPath = readonly (string | number)[] | null;

const problemAt = (
	at: LinesPath,
	line: number,
	field: keyof LineInput,
	message: string,
): Problem => ({ message, ...(at && line >= 0 ? { path: [...at, line, field] } : {}) });

/**
 * Checks that the lines' materials and places are the current tenant's and fit their units, and
 * gives each its material's list price; refuses them otherwise, each problem on its field (`at`).
 */
export async function checkLines(
	tx: Transaction,
	lines: readonly LineInput[],
	at: LinesPath,
): Promise<CheckedLine[]> {
	if (!lines.length) return [];
	const materials = await tx
		.select({ id: material.id, unit: material.unit, unitPrice: material.unitPrice })
		.from(material)
		.where(
			idsInTenant(
				material,
				lines.map((line) => line.materialId),
			),
		);
	const known = new Map(materials.map((row) => [row.id, row]));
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
	const problems: Problem[] = [];
	const checked = lines.flatMap((line, index) => {
		const found = known.get(line.materialId);
		if (!found) {
			problems.push(problemAt(at, index, "materialId", m.materials_order_unknown()));
			return [];
		}
		if (!fitsUnit(line.quantity, found.unit)) {
			problems.push(problemAt(at, index, "quantity", m.materials_order_whole_pieces()));
		} else if (line.quantity > MAX_QUANTITY) {
			const max = formatNumber(MAX_QUANTITY);
			problems.push(problemAt(at, index, "quantity", m.validation_number_max({ max })));
		} else if (line.locationId && !places.has(line.locationId)) {
			problems.push(problemAt(at, index, "locationId", m.materials_place_not_found()));
		}
		return [{ ...line, listPrice: found.unitPrice }];
	});
	Refused.check(problems);
	return checked;
}

/** Joins an order's line to the place it's taken from, if that isn't the warehouse. */
export const ofLine = () =>
	and(eq(lineLocation.lineId, orderLine.id), sameTenant(lineLocation, orderLine));

/** One of the tenant's orders' lines as stored, in the order they were added. */
export const linesOf = (runner: Runner, orderId: number) =>
	runner
		.select({
			id: orderLine.id,
			materialId: orderLine.materialId,
			quantity: orderLine.quantity,
			unitPrice: orderLine.unitPrice,
			locationId: lineLocation.locationId,
		})
		.from(orderLine)
		.leftJoin(lineLocation, ofLine())
		.where(and(eq(orderLine.orderId, orderId), inTenant(orderLine)))
		.orderBy(asc(orderLine.id));

/** A line as the log compares it. */
type LoggedLine = LineInput & { unitPrice?: number };

/**
 * Logs the changes to an order's lines, against the order: a material added (`created`), removed
 * (`deleted`) or its quantity changed (`updated`). Lines are replaced on every save, so they're
 * told apart by material (the subject's id), with their quantities added up, like their stock.
 *
 * Lines that were split, joined or put in another order, so that no quantity changed, are logged as
 * one entry with those lines before and after (each line is rounded, so a split can change the
 * amount), about the material of the first line that differs. So are lines of a material at different
 * prices that exchanged them, with their prices.
 */
export async function recordOrderLines(
	tx: Transaction,
	order: Subject,
	before: readonly LoggedLine[],
	after: readonly LoggedLine[],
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
	const rest = (lines: readonly LoggedLine[]) =>
		lines.filter((line) => was.get(line.materialId) === is.get(line.materialId));
	const [had, has] = [rest(before), rest(after)];
	const moved = Array.from({ length: Math.max(had.length, has.length) }, (_, i) => i).find(
		(i) =>
			had[i]?.materialId !== has[i]?.materialId ||
			had[i]?.quantity !== has[i]?.quantity ||
			had[i]?.unitPrice !== has[i]?.unitPrice ||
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
		const mixed = ({ materialId, unitPrice }: LoggedLine) =>
			[...had, ...has].some(
				(line) => line.materialId === materialId && line.unitPrice !== unitPrice,
			);
		const listed = (lines: readonly LoggedLine[]) =>
			lines.map((line) => ({
				...(line.locationId ? { locationId: line.locationId } : {}),
				// Two materials may have the same name.
				id: line.materialId,
				material: nameOf(line.materialId),
				quantity: line.quantity,
				...(mixed(line) ? { unitPrice: line.unitPrice } : {}),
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

type StoredLine = Awaited<ReturnType<typeof linesOf>>[number];

/**
 * Changes the lines of one of the tenant's orders: the one way to, for the order form, the engineer
 * portal, another module's added material and an accepted quotation. Reads the lines it has, checks
 * the new ones (`checkLines()`), replaces them, takes or returns stock for them as the order's
 * status says (`moveOrderStock()`) and logs what changed against the order (`recordOrderLines()`).
 *
 * A line keeps its price (`linePrices()`), read here and never taken from who submits it; a material
 * new to the order gets its price in `prices`, else today's list price. `lines` may be made from the
 * lines the order has. `permit` refuses what the caller may not change, seeing the same lines. A
 * refusal, a shortage of stock too, is on the line's field (`at`). Call it in the transaction that
 * saves the order.
 */
export async function changeLines(
	tx: Transaction,
	order: { id: number; number: string; status: OrderStatus },
	lines: readonly LineInput[] | ((before: readonly StoredLine[]) => readonly LineInput[]),
	{
		at = null,
		prices,
		permit,
	}: {
		at?: LinesPath;
		prices?: ReadonlyMap<number, number>;
		permit?: (before: readonly StoredLine[]) => void;
	} = {},
) {
	const before = await linesOf(tx, order.id);
	const checked = await checkLines(tx, typeof lines === "function" ? lines(before) : lines, at);
	permit?.(before);
	const after = priceLines(before, checked, at, prices);
	await replaceLines(tx, order.id, after);

	// In the order of the lines it had, like their stock.
	const lineOrder = [...before, ...after].map((line) => line.materialId);
	try {
		await moveOrderStock(tx, order, { status: order.status, lines: after }, null, lineOrder);
	} catch (error) {
		if (!(error instanceof OrderStockShortage)) throw error;
		const short = after.findLastIndex(
			(line) =>
				line.materialId === error.materialId && (line.locationId ?? null) === error.locationId,
		);
		throw new Refused(problemAt(at, short, "quantity", error.message));
	}
	await recordOrderLines(tx, orderSubject(order), before, after);
}

/**
 * Gives each checked line its price (`linePrices()`) and the id of the line it was. Refuses one that
 * may have been either of two at different prices (`matchLines()`), rather than choose.
 */
function priceLines(
	before: readonly StoredLine[],
	lines: readonly CheckedLine[],
	at: LinesPath,
	prices?: ReadonlyMap<number, number>,
): PricedLine[] {
	const { rows, unclear } = matchLines(lines, before);
	if (unclear >= 0) {
		throw new Refused(problemAt(at, unclear, "materialId", m.materials_order_unclear_price()));
	}
	const listed = new Map(lines.map((line) => [line.materialId, line.listPrice]));
	const unitPrices = linePrices(
		lines,
		before,
		(materialId) => prices?.get(materialId) ?? listed.get(materialId)!,
	);
	return lines.map(({ materialId, quantity, locationId }, i) => ({
		id: rows[i]?.id,
		materialId,
		quantity,
		locationId,
		unitPrice: unitPrices[i],
	}));
}

/**
 * Stores an order's priced lines in the place of those it had. A line that stays keeps its id, which
 * an open form knows it by, unless that would put the lines in another order than submitted.
 */
async function replaceLines(tx: Transaction, orderId: number, lines: readonly PricedLine[]) {
	const { organizationId } = requireTenant();
	await tx.delete(orderLine).where(and(eq(orderLine.orderId, orderId), inTenant(orderLine)));
	if (!lines.length) return;
	const inOrder = lines.findIndex(({ id }, i) => !id || (i > 0 && id < lines[i - 1].id!));
	const rows = lines.map(({ id, materialId, quantity, unitPrice }, i) => ({
		// Those after it are numbered anew, higher than any before.
		id: (inOrder === -1 || i < inOrder) && id ? id : undefined,
		organizationId,
		orderId,
		materialId,
		quantity,
		unitPrice,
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

/**
 * The materials module's part of saving an order (`orders.saving`): from the order form, its
 * lines (validated by the form with `form-parts/orders.form.ts`, none when the form had no line
 * inputs; `changeLines()`); for every other change, the stock that follows its status (none is
 * invoiced with a part that has no price yet, `refuseUnpriced()`; taken
 * or returned as the stock ledger says it holds, see `moveOrderStock`); for a deletion, what it
 * held back into stock, its movements no longer referring to it. Answers the problems with the
 * lines, or a shortage of stock, on the form's field where there is one.
 */
export async function saveOrderMaterials(change: OrderMutation): Promise<Problem[] | undefined> {
	const { tx, order } = change;
	try {
		if (change.kind === "delete") await releaseStock(tx, order);
		else if ("form" in change) {
			const { status, form } = change;
			await changeLines(tx, { ...order, status }, form.materials?.lines ?? [], {
				at: ["modules", "materials", "lines"],
			});
		} else {
			if (change.status === "invoiced") await refuseUnpriced(tx, order.id);
			const lines = await linesOf(tx, order.id);
			await moveOrderStock(tx, order, { status: change.status, lines });
		}
	} catch (error) {
		if (!(error instanceof Refused)) throw error;
		return error.problems;
	}
	return undefined;
}

/**
 * Refuses to invoice an order with a part that has no price: it may have been added after the order
 * was put on the draft, whose lines keep their amounts, so it has to be put on again to count.
 */
async function refuseUnpriced(tx: Transaction, orderId: number) {
	const unpriced = await tx
		.select({ name: loosePart.name })
		.from(loosePart)
		.where(and(inTenant(loosePart), eq(loosePart.orderId, orderId), isNull(loosePart.unitPrice)))
		.orderBy(asc(loosePart.id));
	if (!unpriced.length) return;
	const parts = unpriced.map((part) => part.name).join(", ");
	throw new Refused(m.materials_loose_blocks_invoice({ parts }));
}

/**
 * Gives back what an order that's being deleted held. The stock history keeps the order's number,
 * but no longer refers to the order itself. The note is stored, in the language of whoever deletes
 * it.
 */
async function releaseStock(tx: Transaction, order: { id: number; number: string }) {
	const lines = await linesOf(tx, order.id);
	await moveOrderStock(tx, order, { status: null, lines }, m.materials_stock_note_order_deleted());
	await tx
		.update(stockMovement)
		.set({ orderId: null })
		.where(and(eq(stockMovement.orderId, order.id), inTenant(stockMovement)));
}
