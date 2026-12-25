import { and, asc, eq, or } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { engineerWorkStatuses } from "#lib/models.ts";
import { crewOn, jobSpan, spanLength } from "#lib/orders/index.ts";
import { crewOf, plannedOn } from "#lib/orders/server/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant, worksOn } from "#lib/server/auth/index.ts";
import { db, type Transaction, type Runner } from "#lib/server/db/index.ts";
import { inList, insertRows } from "#lib/server/db/parameters.ts";
import { engineer, order } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { scheduleStop as stop } from "./schema.ts";

export function positions(tx: Runner, orderIds: number[]) {
	return tx
		.select({
			orderId: stop.orderId,
			engineerId: stop.engineerId,
			day: stop.day,
			position: stop.position,
		})
		.from(stop)
		.where(and(inTenant(stop), inList(stop.orderId, orderIds)));
}

/** A permutation of exactly the work still on this engineer's day. Recheck under the write lock. */
export async function arrange(
	engineerId: number,
	day: Temporal.PlainDate,
	stops: { before: number; after: number }[],
) {
	return db.transaction((tx) => sequence(tx, engineerId, day, () => stops));
}

/** Merge a crew itinerary into its own slots, leaving the rest of the day in place. */
export function sequenceTrip(
	tx: Transaction,
	engineerId: number,
	day: Temporal.PlainDate,
	ids: number[],
) {
	return sequence(tx, engineerId, day, (jobs) => {
		const included = new Set(ids);
		if (jobs.filter((id) => included.has(id)).length !== ids.length)
			throw new Refused(m.common_save_changed());
		let index = 0;
		return jobs.map((before) => ({ before, after: included.has(before) ? ids[index++] : before }));
	});
}
async function sequence(
	tx: Transaction,
	engineerId: number,
	day: Temporal.PlainDate,
	build: (jobs: number[]) => { before: number; after: number }[],
) {
	const worker = orNotFound(
		await tx.query.engineer.findFirst({ where: idInTenant(engineer, engineerId) }),
		m.common_error_not_found(),
	);
	const planned = await tx
		.select({
			id: order.id,
			number: order.number,
			scheduledFor: order.scheduledFor,
			scheduledUntil: order.scheduledUntil,
		})
		.from(order)
		.where(
			and(
				inTenant(order),
				worksOn(engineerId),
				inList(order.status, engineerWorkStatuses),
				plannedOn({ from: day, until: day }),
			),
		)
		.orderBy(asc(order.scheduledFor), asc(order.id));
	const crews = await crewOf(
		planned.map((job) => job.id),
		tx,
	);
	const jobs = planned.filter((job) =>
		crewOn(job, crews.get(job.id) ?? [], day).some((member) => member.id === engineerId),
	);
	const known = new Map(jobs.map((job) => [job.id, job]));
	const ranks = new Map(
		(await positions(tx, [...known.keys()]))
			.filter((item) => item.engineerId === engineerId && item.day.equals(day))
			.map((item) => [item.orderId, item.position]),
	);
	jobs.sort((a, b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity));
	const stops = build(jobs.map((j) => j.id));
	if (
		jobs.length !== stops.length ||
		new Set(stops.map((s) => s.after)).size !== jobs.length ||
		stops.some((s, i) => s.before !== jobs[i].id || !known.has(s.after))
	)
		throw new Refused(m.common_save_changed());
	const { organizationId } = currentTenant();
	// Of a job of several days only this day's place: the other days keep theirs.
	const ofOneDay = jobs
		.filter((job) => spanLength(jobSpan(job.scheduledFor!, job.scheduledUntil)) === 1)
		.map((job) => job.id);
	await tx
		.delete(stop)
		.where(
			and(
				inTenant(stop),
				eq(stop.engineerId, engineerId),
				inList(stop.orderId, [...known.keys()]),
				or(eq(stop.day, day), inList(stop.orderId, ofOneDay)),
			),
		);
	await insertRows(
		tx,
		stop,
		stops.map(({ after }, i) => ({
			organizationId,
			engineerId,
			orderId: after,
			day,
			position: i + 1,
		})),
	);
	for (const [i, s] of stops.entries()) {
		await recordActivity(tx, {
			action: "updated",
			subject: orderSubject(known.get(s.after)!),
			note: m.schedule_stop_log({ name: worker.name, position: String(i + 1) }),
		});
	}
}
