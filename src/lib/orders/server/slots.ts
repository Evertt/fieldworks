/** Availability for a dispatch proposal. Time windows are half-open in the planner's zone. */
import { and, eq, gt, gte, lt, or } from "drizzle-orm";

import { startOfDay } from "#lib/dates.ts";
import { absences } from "#lib/engineers/extensions.ts";
import { engineerWorkStatuses } from "#lib/models.ts";
import { inTenant, sameTenant } from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { order, orderColleague } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";

import { appointment } from "../appointment.ts";

/** The working day's hours an engineer can be planned in. */
const DAY_START = 8;
const DAY_END = 17;
/** The hours a planned job takes on an engineer's day, to space out the proposed times. */
const JOB_HOURS = 2;

export async function awayBetween(start: Temporal.PlainDate, end: Temporal.PlainDate) {
	const absent = (await collect(absences, { start, end })).flat();
	return (id: number, day: Temporal.PlainDate) =>
		absent.some(
			(each) =>
				each.engineerId === id &&
				Temporal.PlainDate.compare(each.start, day) <= 0 &&
				(!each.end || Temporal.PlainDate.compare(each.end, day) >= 0),
		);
}

/** Include windows crossing midnight, also when a worker is a colleague on the job. */
export async function bookings(
	start: Temporal.PlainDate,
	end: Temporal.PlainDate,
	runner: Runner = db,
) {
	const from = startOfDay(start);
	const planned = await runner
		.select({
			id: order.id,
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
				lt(order.scheduledFor, startOfDay(end.add({ days: 1 }))),
				or(
					gte(order.scheduledFor, from.subtract({ hours: JOB_HOURS })),
					gt(order.scheduledUntil, from),
				),
			),
		);
	type Window = { start: number; end: number };
	const byWorker = new Map<number, Map<number, Window>>();
	for (const { id, lead, other, at, until } of planned) {
		if (!at) continue;
		const window = {
			start: at.epochMilliseconds,
			end: (until && Temporal.Instant.compare(until, at) > 0 ? until : at.add({ hours: JOB_HOURS }))
				.epochMilliseconds,
		};
		for (const worker of [lead, other]) {
			if (worker === null) continue;
			const jobs = byWorker.get(worker) ?? new Map<number, Window>();
			jobs.set(id, window);
			byWorker.set(worker, jobs);
		}
	}
	return (worker: number, day: Temporal.PlainDate, now: Temporal.Instant) => {
		const from = startOfDay(day).epochMilliseconds,
			to = startOfDay(day.add({ days: 1 })).epochMilliseconds;
		const jobs = [...(byWorker.get(worker)?.values() ?? [])].filter(
			(job) => job.start < to && job.end > from,
		);
		const times: string[] = [];
		for (let minutes = DAY_START * 60; minutes <= (DAY_END - JOB_HOURS) * 60; minutes += 30) {
			const plainTime = Temporal.PlainTime.from({
				hour: Math.floor(minutes / 60),
				minute: minutes % 60,
			});
			const at = appointment(day, plainTime);
			if (at.epochMilliseconds <= now.epochMilliseconds) continue;
			const end = at.add({ hours: JOB_HOURS }).epochMilliseconds;
			if (jobs.some((job) => job.start < end && job.end > at.epochMilliseconds)) continue;
			times.push(plainTime.toString({ smallestUnit: "minute" }));
		}
		return { times, jobs: jobs.length };
	};
}
