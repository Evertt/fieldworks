import { and, eq } from "drizzle-orm";

import type { ReservationQuery } from "#lib/engineers/extensions.ts";
import { engineerWorkStatuses } from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";

import { itinerary, windowOf } from "./itinerary.ts";
import { trip, tripOffer } from "./schema.ts";

/** Closing sign-ups leaves the crew assigned until their work finishes. */
export async function crewReservations({ tx, engineerIds, from, until }: ReservationQuery) {
	const runner = tx ?? db;
	const crew = await runner
		.select({ info: trip, engineerId: tripOffer.engineerId })
		.from(tripOffer)
		.innerJoin(...tenantJoin(trip, tripOffer.tripId))
		.where(
			and(
				inTenant(tripOffer),
				inList(tripOffer.engineerId, engineerIds),
				eq(tripOffer.accepted, true),
			),
		);
	if (!crew.length) return [];
	const routes = Map.groupBy(
		await itinerary(
			runner,
			crew.map((r) => r.info.id),
		),
		(s) => s.tripId,
	);
	return crew.flatMap(({ info, engineerId }) => {
		const visits = routes.get(info.id) ?? [];
		if (!visits.some((s) => isOneOf(engineerWorkStatuses, s.status))) return [];
		const { start, end } = windowOf(info, visits);
		if (
			!start ||
			!end ||
			Temporal.Instant.compare(start, until) >= 0 ||
			Temporal.Instant.compare(end, from) <= 0
		)
			return [];
		return [{ engineerId, start, end, source: info.description }];
	});
}
