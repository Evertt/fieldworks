import { TRAVEL_HISTORY_TENANTS } from "$app/env/private";
import { and, eq, gt, lte, or } from "drizzle-orm";

import { currentDay } from "#lib/dates.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { currentTenant, engineersOwn, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { manualDistance, orderTime } from "#lib/server/db/schema.ts";

import type { TimeInput } from "../time/time.ts";
import { validatedLegKey } from "./journey.ts";

const enabled = () => TRAVEL_HISTORY_TENANTS.includes(currentTenant().organizationId);
const expiredThrough = (today: Temporal.PlainDate) => today.subtract({ days: 90 });

/** Validate before inserting the time entry, while the preceding stop is still the same. */
export async function manualLegs(tx: Transaction, input: TimeInput) {
	const entries: Pick<typeof manualDistance.$inferInsert, "leg" | "route" | "kilometres">[] = [];
	if (!enabled() || !input.day.equals(currentDay())) return entries;
	for (const [leg, key, kilometres] of [
		["outbound", input.manualTo, input.distanceTo],
		["back", input.manualBack, input.distanceBack],
	] as const) {
		if (!key || !kilometres) continue;
		const route = await validatedLegKey(tx, input.orderId, leg, key);
		if (route) entries.push({ leg, route, kilometres });
	}
	return entries;
}

type Entry = Pick<
	typeof orderTime.$inferSelect,
	"engineerId" | "day" | "distanceTo" | "distanceBack"
>;

/** Corrections remove their evidence permanently, even if the old value is later typed again. */
export async function forgetCorrectedLegs(
	tx: Transaction,
	before: Entry & { id: number },
	after: Entry,
) {
	const both = before.engineerId !== after.engineerId || !before.day.equals(after.day);
	const outbound = both || before.distanceTo !== after.distanceTo;
	const back = both || before.distanceBack !== after.distanceBack;
	if (!outbound && !back) return;
	await tx
		.delete(manualDistance)
		.where(
			and(
				inTenant(manualDistance),
				eq(manualDistance.entryId, before.id),
				outbound && back ? undefined : eq(manualDistance.leg, outbound ? "outbound" : "back"),
			),
		);
}

/** A directional business route, including the versions of its two endpoints. */
export async function historicalDistance(route: string): Promise<number | null> {
	if (!enabled()) return null;
	const today = currentDay();
	const readings = await db
		.selectDistinct({ day: manualDistance.day, kilometres: manualDistance.kilometres })
		.from(manualDistance)
		.innerJoin(...tenantJoin(orderTime, manualDistance.entryId))
		.where(
			and(
				inTenant(manualDistance),
				await engineersOwn(manualDistance.engineerId),
				eq(manualDistance.route, route),
				gt(manualDistance.day, expiredThrough(today)),
				lte(manualDistance.day, today),
				await visibleOrNone("order_time"),
				eq(orderTime.engineerId, manualDistance.engineerId),
				eq(orderTime.day, manualDistance.day),
				or(
					and(
						eq(manualDistance.leg, "outbound"),
						eq(orderTime.distanceTo, manualDistance.kilometres),
					),
					and(
						eq(manualDistance.leg, "back"),
						eq(orderTime.distanceBack, manualDistance.kilometres),
					),
				),
			),
		)
		.orderBy(manualDistance.kilometres);

	// Counting the same drive on two time entries cannot make an estimate more reliable.
	const n = readings.length;
	if (new Set(readings.map((row) => row.day.toString())).size < 3) return null;
	const middle = Math.floor(n / 2);
	const median = (readings[middle].kilometres + readings[Math.floor((n - 1) / 2)].kilometres) / 2;
	const tolerance = Math.max(1, median / 10);
	return readings.every((row) => Math.abs(row.kilometres - median) <= tolerance) ? median : null;
}

/** The daily sweep also runs after an organization leaves the pilot. */
export async function deleteOldDistances(today: Temporal.PlainDate) {
	await db
		.delete(manualDistance)
		.where(and(inTenant(manualDistance), lte(manualDistance.day, expiredThrough(today))));
}
