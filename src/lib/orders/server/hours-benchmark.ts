import { and, desc, eq, gt, ne } from "drizzle-orm";

import { doneOrderStatuses } from "#lib/models.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { equipment, order, orderUnit } from "#lib/server/db/schema.ts";

/** How many comparable orders the hours need before they're compared. */
const MIN_SAMPLE = 3;
/** The most comparable orders read, the latest first. */
const SAMPLE_LIMIT = 200;
const median = (values: number[]) => {
	if (!values.length) return null;
	const sorted = values.toSorted((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const round = (value: number, step = 0.25) => Math.round(value / step) * step;

/** Field estimates need recorded labour on this unit. Only the office check falls back to
 * wider comparisons when fewer than three jobs fit the unit categories. */
export async function hoursBenchmark(
	found: {
		id?: number;
		type: (typeof order.$inferSelect)["type"];
	} & ({ unitId: number } | { unitCount: number; categoryIds: number[] }),
) {
	const exact = "unitId" in found;
	const filter = exact
		? eq(orderUnit.equipmentId, found.unitId)
		: inList(equipment.categoryId, found.categoryIds);
	const alike = and(
		inTenant(order),
		eq(order.type, found.type),
		inList(order.status, doneOrderStatuses),
		found.id ? ne(order.id, found.id) : undefined,
		exact ? gt(order.laborHours, 0) : undefined,
	);
	const columns = { id: order.id, laborHours: order.laborHours, createdAt: order.createdAt };
	const comparable = (byCategory: boolean) =>
		byCategory
			? db
					.selectDistinct(columns)
					.from(orderUnit)
					.innerJoin(...tenantJoin(order, orderUnit.orderId))
					.innerJoin(...tenantJoin(equipment, orderUnit.equipmentId))
					.where(and(inTenant(orderUnit), alike, filter))
					.orderBy(desc(order.createdAt))
					.limit(SAMPLE_LIMIT)
			: db
					.select(columns)
					.from(order)
					.where(alike)
					.orderBy(desc(order.createdAt))
					.limit(SAMPLE_LIMIT);
	let byCategory = exact || found.categoryIds.length > 0;
	let rows = byCategory ? await comparable(true) : [];
	if (rows.length < MIN_SAMPLE && !exact) {
		byCategory = false;
		rows = await comparable(false);
	}
	if (rows.length < MIN_SAMPLE) return { sample: rows.length, byCategory, expected: null };
	const counts = await db
		.select({ orderId: orderUnit.orderId, equipmentId: orderUnit.equipmentId })
		.from(orderUnit)
		.where(
			and(
				inTenant(orderUnit),
				inList(
					orderUnit.orderId,
					rows.map((row) => row.id),
				),
			),
		);
	const unitsOf = new Map<number, number>();
	for (const row of counts) unitsOf.set(row.orderId, (unitsOf.get(row.orderId) ?? 0) + 1);
	const perUnit = median(rows.map((row) => row.laborHours / Math.max(1, unitsOf.get(row.id) ?? 0)));
	const expected =
		perUnit === null ? null : round(perUnit * (exact ? 1 : Math.max(1, found.unitCount)));
	return { sample: rows.length, byCategory, expected: expected || null };
}
