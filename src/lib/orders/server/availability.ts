import { and, eq, gt, gte, lt, or } from "drizzle-orm";

import { dayOf } from "#lib/dates.ts";
import {
	absences,
	reservations,
	type ReservationQuery,
	type Reservation,
} from "#lib/engineers/extensions.ts";
import { absentOn } from "#lib/engineers/index.ts";
import { engineerWorkStatuses } from "#lib/models.ts";
import { inTenant, sameTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList, notInList } from "#lib/server/db/parameters.ts";
import { order, orderColleague } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";

import { JOB_HOURS, jobEnd } from "../appointment.ts";

export async function absencesBetween(
	start: Temporal.PlainDate,
	end: Temporal.PlainDate,
	tx?: Transaction,
) {
	return (await collect(absences, { tx, start, end })).flat();
}

const lastDay = (end: Temporal.Instant) => dayOf(end.subtract({ nanoseconds: 1 }));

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

	const jobs = new Map<number, Map<string, Reservation>>();
	for (const { number, lead, other, at, until } of planned) {
		if (!at) continue;
		for (const engineerId of [lead, other]) {
			if (engineerId === null) continue;
			const worker = jobs.get(engineerId) ?? new Map<string, Reservation>();
			worker.set(number, { engineerId, start: at, end: jobEnd(at, until), source: number });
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
