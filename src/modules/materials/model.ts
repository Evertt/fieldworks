/**
 * The materials module's model: units and quantities, stock levels, which orders hold stock, the
 * kinds of stock movement, and how materials are numbered. Isomorphic, so the seed script can use
 * it too.
 */
import { isHundredths } from "#lib/amounts.ts";
import type { OrderStatus } from "#lib/models.ts";
import type { NumberFormat } from "#lib/numbering.ts";
import { isOneOf } from "#lib/one-of.ts";

/** @labels materialUnit materialUnitSymbol */
export const materialUnits = ["pcs", "m", "kg", "l"] as const;
export type MaterialUnit = (typeof materialUnits)[number];

/** The smallest amount of a unit: whole pieces; metres, kilos and litres to two decimals. */
export const quantityStep = (unit: MaterialUnit) => (unit === "pcs" ? 1 : 0.01);

/** Whether `quantity` is a multiple of the unit's step, e.g. no half pieces. */
export const fitsUnit = (quantity: number, unit: MaterialUnit) =>
	unit === "pcs" ? Number.isInteger(quantity) : isHundredths(quantity);

/** @labels stockLevel */
export const stockLevels = ["out", "low", "in_stock"] as const;
export type StockLevel = (typeof stockLevels)[number];

/**
 * Below how much of each unit a material is running low: 10 pieces, or 50 metres, kilos or
 * litres. The materials list works out stock levels in SQL from these too (`stockLevelSql` in `./server/stock.ts`).
 */
export const lowStockThresholds: Readonly<Record<MaterialUnit, number>> = {
	pcs: 10,
	m: 50,
	kg: 50,
	l: 50,
};

/** Below this much a material is running low. */
export const lowStockThreshold = (unit: MaterialUnit) => lowStockThresholds[unit];

/** Out of stock at nothing (or less), low below the unit's threshold, else in stock. */
export const stockLevel = (stock: number, unit: MaterialUnit): StockLevel =>
	stock <= 0 ? "out" : stock < lowStockThreshold(unit) ? "low" : "in_stock";

/** A quantity to two decimals (the finest any unit is counted in), without floating-point noise. */
export const roundQuantity = (quantity: number) => Math.round(quantity * 100) / 100 || 0;

/**
 * Orders whose material lines hold stock: from scheduled on. A quote's lines are only a proposal,
 * and a cancelled order gives its materials back.
 */
const stockHoldingStatuses = [
	"scheduled",
	"on_the_way",
	"in_progress",
	"completed",
	"invoiced",
] as const satisfies OrderStatus[];

/** Whether an order with `status` holds its lines' stock. */
export const holdsStock = (status: OrderStatus) => isOneOf(stockHoldingStatuses, status);

/**
 * Why a material's stock changed: its opening balance, a delivery, a count that found a different
 * amount, an order line taking it (consumption) or giving it back (return), or another module
 * setting it aside for an order of its own (reservation, e.g. a parts shop's order) and letting it
 * go again (release, when that's cancelled), or moving it between places (transfer).
 * @labels stockMovementKind
 */
export const stockMovementKinds = [
	"opening_balance",
	"receipt",
	"adjustment",
	"consumption",
	"return",
	"reservation",
	"release",
	"transfer",
] as const;
export type StockMovementKind = (typeof stockMovementKinds)[number];

/** A material's code: `MAT-0001`, sequential per organization. */
export const materialNumberFormat: NumberFormat = { prefix: "MAT-", digits: 4 };

/** A line of an order as someone submits it, as far as it says which line of the order it was. */
interface LineLike {
	id?: number | null;
	materialId: number;
	quantity: number;
	locationId?: number | null;
}

/**
 * Which of the order's `stored` lines each of the submitted `lines` was, each at most once: the one
 * it names (`id`) if that's still of its material. A line that names none (a new one, or from an app
 * that doesn't send them) is one of the lines left of its material: the same one, else the first.
 *
 * `unclear` is the first line (its index, else -1) that may as well have been another: it names none,
 * and of its material, which the order has at different prices, lines are missing.
 */
export function matchLines<Stored extends LineLike & { unitPrice: number }>(
	lines: readonly LineLike[],
	stored: readonly Stored[],
): { rows: (Stored | undefined)[]; unclear: number } {
	const left = new Set(stored);
	const found: (Stored | undefined)[] = lines.map(() => undefined);
	const claim = (is: (line: LineLike, row: Stored) => boolean) => {
		for (const [i, line] of lines.entries()) {
			if (found[i]) continue;
			found[i] = [...left].find((row) => row.materialId === line.materialId && is(line, row));
			if (found[i]) left.delete(found[i]);
		}
	};
	claim((line, row) => line.id === row.id);
	claim(
		(line, row) =>
			line.quantity === row.quantity && (line.locationId ?? null) === (row.locationId ?? null),
	);
	const unclear = lines.findIndex((line, i) => {
		if (found[i] && found[i].id === line.id) return false;
		const same = (row: Stored) => row.materialId === line.materialId;
		const prices = new Set(stored.filter(same).map((row) => row.unitPrice));
		return prices.size > 1 && [...left].some(same);
	});
	claim(() => true);
	return { rows: found, unclear };
}

/**
 * What each of the submitted `lines` costs, in cents each: the price of the `stored` line it was
 * (`matchLines()`: an order can have a material twice, at different prices), else what the order has
 * the material at already, else `priceOf` it. The order form shows it and the server saves it.
 */
export const linePrices = (
	lines: readonly LineLike[],
	stored: readonly (LineLike & { unitPrice: number })[],
	priceOf: (materialId: number) => number,
) =>
	matchLines(lines, stored).rows.map(
		(row, i) =>
			(row ?? stored.find((each) => each.materialId === lines[i].materialId))?.unitPrice ??
			priceOf(lines[i].materialId),
	);
