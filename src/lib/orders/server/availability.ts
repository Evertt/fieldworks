import { and, eq, gt, gte, lt, or } from "drizzle-orm";

import { dayOf, startOfDay } from "#lib/dates.ts";
import {
	reservations,
	type ReservationQuery,
	type Reservation,
} from "#lib/engineers/extensions.ts";
import { absentOn } from "#lib/engineers/index.ts";
import { absencesBetween } from "#lib/engineers/server/index.ts";
import { engineerWorkStatuses } from "#lib/models.ts";
import { inTenant, sameTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList, notInList } from "#lib/server/db/parameters.ts";
import { order, orderColleague } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";

import { JOB_HOURS, jobEnd, jobSpan, type WorkerDays, workerSpan } from "../appointment.ts";
import { workerDaysOf } from "./work-days.ts";

const lastDay = (end: Temporal.Instant) => dayOf(end.subtract({ nanoseconds: 1 }));

/** The part of a job from `at` until `until` that someone with `days` of their own works on it. */
function ownWindow(at: Temporal.Instant, until: Temporal.Instant | null, days: WorkerDays) {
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
			lead: order.engineerId,
			other: orderColleague.engineerId,
			at: order.scheduledFor,
			until: order.scheduledUntil,
		})
		.from(order)
		.leftJoin(
			orderColleague,
			and(sameTenant(order, orderColleague), eq(orderColleague.orderId, order.id)),
		)
		.where(
			and(
				inTenant(order),
				inList(order.status, engineerWorkStatuses),
				lt(order.scheduledFor, until),
				notInList(order.id, excludeOrderIds),
				or(inList(order.engineerId, engineerIds), inList(orderColleague.engineerId, engineerIds)),
				or(
					gte(order.scheduledFor, from.subtract({ hours: JOB_HOURS })),
					gt(order.scheduledUntil, from),
				),
			),
		);

	const own = new Map(
		(
			await workerDaysOf(
				planned.map((job) => job.id),
				tx,
			)
		).map((days) => [`${days.orderId}/${days.engineerId}`, days]),
	);
	const jobs = new Map<number, Map<string, Reservation>>();
	for (const { id, number, lead, other, at, until } of planned) {
		if (!at) continue;
		for (const engineerId of [lead, other]) {
			if (engineerId === null) continue;
			const worker = jobs.get(engineerId) ?? new Map<string, Reservation>();
			const days = own.get(`${id}/${engineerId}`);
			const window = days ? ownWindow(at, until, days) : { start: at, end: jobEnd(at, until) };
			worker.set(number, { engineerId, ...window, source: number });
			jobs.set(engineerId, worker);
		}
	}
	const blocks = Map.groupBy(reserved, (r) => r.engineerId);
	return (id: number, start: Temporal.Instant, end: Temporal.Instant) => {
		const overlaps = (r: Reservation) =>
			Temporal.Instant.compare(r.start, end) < 0 && Temporal.Instant.compare(r.end, start) > 0;
		const booked = [...(jobs.get(id)?.values() ?? [])].filter(overlaps);
		const busy = blocks.get(id)?.find(overlaps) ?? booked[0];
		const absent = absentOn(away, dayOf(start), lastDay(end)).some((a) => a.engineerId === id);
		return { absent, busy: busy?.source, jobs: booked.length };
	};
}
