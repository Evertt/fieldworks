import { and, eq } from "drizzle-orm";

import { dayOf } from "#lib/dates.ts";
import { inSpan, jobSpan, workerSpan } from "#lib/orders/index.ts";
import { myDaysOn } from "#lib/orders/server/index.ts";
import {
	engineerOrder,
	engineersOwn,
	inTenant,
	sameTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { depot, order } from "#lib/server/db/schema.ts";

import { availability, fitsWindow, intact, itinerary } from "./itinerary.ts";
import { trip, tripDepot, tripOffer, tripStop } from "./schema.ts";

export const linkedDepots = (tripIds: number[]) =>
	db
		.select({ tripId: tripDepot.tripId, side: tripDepot.side, id: depot.id, name: depot.name })
		.from(tripDepot)
		.innerJoin(...tenantJoin(depot, tripDepot.depotId))
		.where(and(inTenant(tripDepot), inList(tripDepot.tripId, tripIds)));

/** A trip reserves a crew member, but the order still decides who works at each stop. */
export async function assignedDepots({
	orderId,
	day,
}: {
	orderId: number;
	day: Temporal.PlainDate;
}) {
	const candidates = await db
		.select({ info: trip, position: tripStop.position, window: tripOffer.availability })
		.from(tripStop)
		.innerJoin(...tenantJoin(order, tripStop.orderId))
		.innerJoin(...tenantJoin(trip, tripStop.tripId))
		.innerJoin(tripOffer, and(sameTenant(tripOffer, trip), eq(tripOffer.tripId, trip.id)))
		.where(
			and(
				inTenant(tripStop),
				await engineerOrder({ id: orderId }),
				await engineersOwn(tripOffer.engineerId),
				eq(tripOffer.accepted, true),
			),
		);
	if (!candidates.length) return null;
	const ids = candidates.map(({ info }) => info.id);
	const [links, stops, own] = await Promise.all([
		linkedDepots(ids),
		itinerary(db, ids),
		myDaysOn([orderId]),
	]);
	const visits = Map.groupBy(stops, (s) => s.tripId);
	const [match, other] = candidates.filter(({ info, window }) => {
		const jobs = visits.get(info.id) ?? [];
		return (
			intact(info, jobs) &&
			fitsWindow(info, jobs) &&
			(window === null || window === availability(info, jobs))
		);
	});
	if (!match || other) return null;
	const { info, position } = match;
	const stop = visits.get(info.id)?.find((s) => s.id === orderId);
	if (!stop?.scheduledFor) return null;
	const bases = links.filter((l) => l.tripId === info.id);

	const job = jobSpan(stop.scheduledFor, stop.scheduledUntil);
	if (!inSpan(workerSpan(job, own.get(orderId)), day)) return null;
	const startDepotId =
		position === 1 && day.equals(job.from) && (!info.startsAt || day.equals(dayOf(info.startsAt)))
			? (bases.find((l) => l.side === "start")?.id ?? null)
			: null;
	const endDepotId =
		position === info.stopCount &&
		day.equals(job.until) &&
		(!info.endsAt || day.equals(dayOf(info.endsAt)))
			? (bases.find((l) => l.side === "end")?.id ?? null)
			: null;
	return { startDepotId, endDepotId };
}
