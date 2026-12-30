import { and, asc, desc, eq, getTableColumns, gte, isNull, lt, lte, or, sql } from "drizzle-orm";

import { startOfDay } from "#lib/dates.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { engineersOwn, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { depot, engineer, order, orderTime, orderTimeReturn } from "#lib/server/db/schema.ts";

import { absence, compare } from "../model.ts";
import { returnLink } from "./journeys.ts";
import type { Period, SheetViewer } from "./read.ts";
import {
	workforceAbsence as away,
	workforceTime as time,
	workforceJourney as journey,
	workforceOption as option,
} from "./schema.ts";

/** What the hours of a period are made of, as far as the viewer may read it. */
export async function sheetRows(
	viewer: SheetViewer,
	{ start, end, year }: Period,
	tx?: Transaction,
) {
	const first = start.with({ year, month: 1, day: 1 }),
		last = first.with({ month: 12, day: 31 });
	// Historical visits remain the worker's. Only a currently readable order contributes a number.
	const orders = await visibleOrNone("order", "read", viewer);
	// Correcting the visit day also moves the same worker's leg. A removed or reassigned
	// visit cannot move the original worker's confirmed travel to somebody else's sheet.
	// Read the preceding day for overnight overlaps, even across a week or month boundary.
	const previous = start.subtract({ days: 1 });
	const journeyDay = sql<string>`coalesce(${orderTime.day},${journey.day})`;
	const [visits, journeys, entries, records] = await Promise.all([
		(tx ?? db)
			.select({
				entry: orderTime,
				entryVersion: editVersion("order_time", orderTime.id),
				declared: orderTimeReturn.entryId,
				depot: depot.name,
				number: sql<string | null>`case when ${orders} then ${order.number} end`,
			})
			.from(orderTime)
			.innerJoin(...tenantJoin(order, orderTime.orderId))
			.leftJoin(orderTimeReturn, returnLink)
			.leftJoin(...tenantJoin(depot, orderTimeReturn.depotId))
			.where(
				and(
					inTenant(orderTime),
					viewer.audience === "engineer" ? await engineersOwn(orderTime.engineerId) : undefined,
					gte(orderTime.day, previous),
					lte(orderTime.day, end),
				),
			)
			.orderBy(asc(orderTime.workStart)),
		(tx ?? db)
			.select({
				id: journey.id,
				version: editVersion("workforce_journey", journey.id),
				engineerId: journey.engineerId,
				entryId: journey.entryId,
				day: journeyDay.mapWith(journey.day),
				leg: journey.leg,
				minutes: journey.minutes,
				distance: journey.distance,
				startedAt: journey.startedAt,
				endedAt: journey.endedAt,
				source: journey.source,
				companyMinutes: journey.companyMinutes,
				companyDistance: journey.companyDistance,
			})
			.from(journey)
			.leftJoin(
				orderTime,
				and(
					tenantJoin(orderTime, journey.entryId)[1],
					eq(orderTime.engineerId, journey.engineerId),
				),
			)
			.where(
				and(
					inTenant(journey),
					await visibleOrNone("workforce_journey", "read", viewer),
					or(
						and(gte(journeyDay, previous.toString()), lte(journeyDay, end.toString())),
						// A corrected visit day moves the total, but a recorded interval may still occupy the old day.
						and(
							gte(journey.startedAt, startOfDay(previous)),
							lt(journey.startedAt, startOfDay(end.add({ days: 1 }))),
						),
					),
				),
			),
		(tx ?? db)
			.select({ ...getTableColumns(time), version: editVersion("workforce_time", time.id) })
			.from(time)
			.where(
				and(
					inTenant(time),
					await visibleOrNone("workforce_time", "read", viewer),
					gte(time.day, previous),
					lte(time.day, end),
				),
			)
			.orderBy(asc(time.start)),
		(tx ?? db)
			.select({
				row: away,
				version: editVersion("workforce_absence", away.id),
				name: engineer.name,
				type: option.name,
			})
			.from(away)
			.innerJoin(...tenantJoin(engineer, away.engineerId))
			.leftJoin(...tenantJoin(option, away.typeId))
			.where(
				and(
					inTenant(away),
					await visibleOrNone("workforce_absence", "read", viewer),
					or(
						eq(away.state, "pending"),
						isNull(away.end),
						and(
							lte(away.start, compare(end, last) > 0 ? end : last),
							gte(away.end, compare(start, first) < 0 ? start : first),
						),
					),
				),
			)
			.orderBy(desc(away.id)),
	]);
	return {
		visits,
		journeys,
		entries,
		absences: records.map(({ row, version, ...labels }) => ({
			...labels,
			row: absence({ ...row, version }),
		})),
	};
}
export type SheetRows = Awaited<ReturnType<typeof sheetRows>>;
