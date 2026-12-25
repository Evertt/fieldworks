import { and, gt, gte, lt, or } from "drizzle-orm";

import { dayOf, startOfDay } from "#lib/dates.ts";
import {
	reservations,
	type ReservationQuery,
	type Reservation,
} from "#lib/engineers/extensions.ts";
import { absentOn } from "#lib/engineers/index.ts";
import { absencesBetween } from "#lib/engineers/server/index.ts";
import { engineerWorkStatuses } from "#lib/models.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList, notInList } from "#lib/server/db/parameters.ts";
import { order } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";

import { JOB_HOURS, jobEnd, jobSpan, type WorkerDays, workerSpan } from "../appointment.ts";
import { crewOf } from "./crew.ts";

const lastDay = (end: Temporal.Instant) => dayOf(end.subtract({ nanoseconds: 1 }));

/** The part of a job from `at` until `until` that someone with `days` of their own works on it. */
function ownWindow(at: Temporal.Instant, until: Temporal.Instant | null, days: WorkerDays | null) {
	const job = jobSpan(at, until);
	const span = workerSpan(job, days);
	return {
		start: span.from.equals(job.from) ? at : startOfDay(span.from),
		end: span.until.equals(job.until) ? jobEnd(at, until) : startOfDay(span.until.add({ days: 1 })),
	};
}

/** Load once per planning range. Count actual jobs only, including colleagues, and check half-open windows. */
export async function engineerAvailability(
	query: ReservationQuery,
	excludeOrderIds: readonly number[] = [],
) {
	const { tx, from, until, engineerIds } = query;
	const away = await absencesBetween(dayOf(from), lastDay(until), tx);
	const reserved = (await collect(reservations, query)).flat();
	const planned = await (tx ?? db)
		.select({
			id: order.id,
			number: order.number,
			at: order.scheduledFor,
			until: order.scheduledUntil,
		})
		.from(order)
		.where(
			and(
				inTenant(order),
				inList(order.status, engineerWorkStatuses),
				lt(order.scheduledFor, until),
				notInList(order.id, excludeOrderIds),
				or(
					gte(order.scheduledFor, from.subtract({ hours: JOB_HOURS })),
					gt(order.scheduledUntil, from),
				),
			),
		);

	const crews = await crewOf(
		planned.map((job) => job.id),
		tx,
	);
	const jobs = new Map<number, Reservation[]>();
	for (const { id, number, at, until } of planned) {
		if (!at) continue;
		for (const { id: engineerId, days } of crews.get(id) ?? []) {
			if (!engineerIds.includes(engineerId)) continue;
			const job = { engineerId, ...ownWindow(at, until, days), source: number };
			jobs.set(engineerId, [...(jobs.get(engineerId) ?? []), job]);
		}
	}
	const blocks = Map.groupBy(reserved, (r) => r.engineerId);
	return (id: number, start: Temporal.Instant, end: Temporal.Instant) => {
		const overlaps = (r: Reservation) =>
			Temporal.Instant.compare(r.start, end) < 0 && Temporal.Instant.compare(r.end, start) > 0;
		const booked = (jobs.get(id) ?? []).filter(overlaps);
		const busy = blocks.get(id)?.find(overlaps) ?? booked[0];
		const absent = absentOn(away, dayOf(start), lastDay(end)).some((a) => a.engineerId === id);
		return { absent, busy: busy?.source, jobs: booked.length };
	};
}
