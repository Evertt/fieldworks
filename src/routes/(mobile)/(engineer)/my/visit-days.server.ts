/** The engineer's stops by day, in the order the office arranged them. */
import { and, asc, eq, gte, lt, ne } from "drizzle-orm";

import { currentDay, dayOf, startOfDay } from "#lib/dates.ts";
import { doneOrderStatuses, engineerWorkStatuses } from "#lib/models.ts";
import type { TravelDay } from "#lib/orders/index.ts";
import { myDaysOn, plannedIn } from "#lib/orders/server/index.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { engineersOwn, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, order, orderTime } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { visitSequence } from "#lib/shells/engineer/extensions.ts";

import { groupByDay } from "./work.ts";

/** Share My work's assignment days and dispatcher's stop ordering. */
export async function withVisitDays<
	T extends { id: number; scheduledFor: Temporal.Instant | null },
>(open: T[]) {
	const ids = open.map((job) => job.id);
	const [stops, ownDays] = await Promise.all([collect(visitSequence, ids), myDaysOn(ids)]);
	const placesOf = Map.groupBy(stops.flat(), (stop) => stop.orderId);
	return open.map((job) => {
		const places = (placesOf.get(job.id) ?? []).map(({ day, position }) => ({ day, position }));
		const first = job.scheduledFor && dayOf(job.scheduledFor);
		return {
			...job,
			/** The days of it that are theirs, if not all. */
			workerDays: ownDays.get(job.id) ?? null,
			places,
			/** Its place on its first day: what an installed app from before `places` reads. */
			position: places.find(({ day }) => first?.equals(day))?.position ?? null,
		};
	});
}

/** An assigned stop is evidence against an automatic return, never proof of a journey. */
export async function travelToday(id: number): Promise<TravelDay | null> {
	const day = currentDay();
	const mine = await visibleOrNone("order");
	const [open, completed, timed] = await Promise.all([
		db
			.select({
				id: order.id,
				scheduledFor: order.scheduledFor,
				scheduledUntil: order.scheduledUntil,
				name: customer.name,
			})
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(
				and(
					mine,
					inList(order.status, engineerWorkStatuses),
					plannedIn([null, { from: null, to: day.toString() }]),
				),
			)
			.orderBy(asc(order.scheduledFor), asc(order.id)),
		db
			.select({ id: order.id })
			.from(order)
			.where(
				and(
					mine,
					ne(order.id, id),
					inList(order.status, doneOrderStatuses),
					gte(order.completedAt, startOfDay(day)),
					lt(order.completedAt, startOfDay(day.add({ days: 1 }))),
				),
			)
			.limit(1),
		db
			.select({ id: orderTime.id })
			.from(orderTime)
			.where(
				and(
					await visibleOrNone("order_time"),
					await engineersOwn(orderTime.engineerId),
					ne(orderTime.orderId, id),
					eq(orderTime.day, day),
				),
			)
			.limit(1),
	]);
	const groups = groupByDay(await withVisitDays(open), day);
	const stops = groups.find((group) => group.day?.equals(day))?.orders ?? [];
	// Unfinished, undated or recently closed work makes the day ambiguous.
	// An office or crew completion alone doesn't prove this engineer was there.
	const uncertain = groups.some((group) => group.day === null) || completed.length > 0;
	const index = stops.findIndex((stop) => stop.id === id);
	if (index < 0) return null;
	const previousVisit = timed.length > 0;
	return {
		day,
		previousVisit,
		nextCustomer: stops[index + 1]?.name ?? null,
		firstVisit: index === 0 && !previousVisit && !uncertain,
		onlyVisit: stops.length === 1 && !previousVisit && !uncertain,
	};
}
