import { and, eq, isNotNull, lt, or, gt, gte } from "drizzle-orm";
import * as v from "valibot";

import { dayOf, getTimeZone } from "#lib/dates.ts";
import { absences } from "#lib/engineers/extensions.ts";
import { engineerWorkStatuses } from "#lib/models.ts";
import {
	transitionOrder,
	setOrderColleagues,
	colleaguesOf,
	orderCommitted,
} from "#lib/orders/server/index.ts";
import {
	text,
	textMax,
	omittableText,
	optionalDate,
	optionalTime,
	id,
	wholeIn,
} from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import {
	asWorker,
	currentTenant,
	idInTenant,
	inTenant,
	idsInTenant,
	worksOn,
	engineersOwn,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList, insertRows, notInList } from "#lib/server/db/parameters.ts";
import { engineer, order } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { sequenceTrip } from "#modules/schedule/api/sequence.server.ts";

import {
	availability,
	occupiedUntil,
	itinerary,
	stateOf,
	windowOf,
	timing,
	type Trip,
} from "./itinerary.ts";
import { trip, tripOffer, tripStop } from "./schema.ts";

const missing = m.common_error_not_found;
const tenant = () => currentTenant().organizationId;
const get = async (tx: Transaction, id: number) =>
	orNotFound(await tx.query.trip.findFirst({ where: idInTenant(trip, id) }), missing());
const subject = (row: Trip) => ({ type: "trip" as const, id: row.id, label: row.description });
const offerSubject = (id: number, label: string) => ({ type: "trip_offer" as const, id, label });
const parent = (id: number, label: string) => ({ type: "engineer" as const, id, label });
const offers = (id: number) => and(inTenant(tripOffer), eq(tripOffer.tripId, id));

export const tripSchema = v.object({
	description: v.pipe(text(), textMax(200)),
	required: wholeIn({ min: 1, max: 100 }),
	startPlace: omittableText(240),
	endPlace: omittableText(240),
	startDay: v.optional(optionalDate(), ""),
	endDay: v.optional(optionalDate(), ""),
	startTime: v.optional(optionalTime(), ""),
	endTime: v.optional(optionalTime(), ""),
	stops: v.pipe(
		v.array(v.object({ orderId: id() })),
		v.minLength(1, m.trips_choose),
		v.maxLength(50, m.trips_choose),
	),
});
function at(day: Temporal.PlainDate | null, time: string | null) {
	if (!day && !time) return null;
	if (!day || !time) throw new Refused(m.trips_pair());
	return day.toZonedDateTime({ timeZone: getTimeZone(), plainTime: time }).toInstant();
}
export async function create({
	stops,
	startDay,
	endDay,
	startTime,
	endTime,
	...values
}: v.InferOutput<typeof tripSchema>) {
	await db.transaction(async (tx) => {
		const organizationId = tenant();
		const ids = stops.map((s) => s.orderId);
		const jobs = await tx.select(timing).from(order).where(idsInTenant(order, ids));
		if (jobs.length !== ids.length) throw new Refused(m.trips_choose());
		const [row] = await tx
			.insert(trip)
			.values({
				...values,
				organizationId,
				stopCount: ids.length,
				startsAt: at(startDay, startTime),
				endsAt: at(endDay, endTime),
			})
			.returning();
		if (
			stateOf(
				row,
				ids.map((id) => jobs.find((j) => j.id === id)!),
				0,
			) !== "open"
		)
			throw new Refused(m.trips_dates());
		await insertRows(
			tx,
			tripStop,
			ids.map((orderId, i) => ({ organizationId, tripId: row.id, orderId, position: i + 1 })),
		);
		await recordActivity(tx, {
			action: "created",
			subject: subject(row),
			note: m.trips_needed({ count: String(row.required) }),
		});
	});
}

export async function close(id: number) {
	await db.transaction(async (tx) => {
		const row = await get(tx, id);
		if (row.closed) throw new Refused(m.common_save_changed());
		await tx.update(trip).set({ closed: true }).where(idInTenant(trip, id));
		await recordActivity(tx, { action: "cancelled", subject: subject(row) });
	});
}

async function open(tx: Transaction, row: Trip) {
	const stops = await itinerary(tx, [row.id]);
	const accepted = await tx
		.select({ id: tripOffer.id })
		.from(tripOffer)
		.where(and(offers(row.id), eq(tripOffer.accepted, true)));
	if (stateOf(row, stops, accepted.length) !== "open") throw new Refused(m.trips_unavailable());
	return stops;
}

export async function offer(id: number, window: string) {
	const { engineerId, workerName } = await asWorker();
	await db.transaction(async (tx) => {
		const row = await get(tx, id);
		const jobs = await open(tx, row);
		if (availability(row, jobs) !== window) throw new Refused(m.common_save_changed());
		const worker = await tx.query.engineer.findFirst({ where: idInTenant(engineer, engineerId) });
		if (
			!worker?.active ||
			(await tx.query.tripOffer.findFirst({
				where: and(offers(id), await engineersOwn(tripOffer.engineerId)),
			}))
		)
			throw new Refused(m.trips_unavailable());
		const [entry] = await tx
			.insert(tripOffer)
			.values({ organizationId: tenant(), tripId: id, engineerId, availability: window })
			.returning();
		await recordActivity(tx, {
			action: "created",
			subject: offerSubject(entry.id, row.description),
			parent: parent(engineerId, workerName),
		});
	});
}

export async function withdraw(id: number) {
	const { engineerId, workerName } = await asWorker();
	await db.transaction(async (tx) => {
		const entry = orNotFound(
			await tx.query.tripOffer.findFirst({
				where: and(idInTenant(tripOffer, id), await engineersOwn(tripOffer.engineerId)),
			}),
			missing(),
		);
		if (entry.accepted) throw new Refused(m.common_save_changed());
		const row = await get(tx, entry.tripId);
		await tx.delete(tripOffer).where(idInTenant(tripOffer, id));
		await recordActivity(tx, {
			action: "cancelled",
			subject: offerSubject(id, row.description),
			parent: parent(engineerId, workerName),
		});
	});
}

async function available(
	tx: Transaction,
	engineerId: number,
	row: Trip,
	stops: Awaited<ReturnType<typeof itinerary>>,
) {
	const { start, end } = windowOf(row, stops);
	if (!start || !end) throw new Refused(m.trips_dates());
	const days = { start: dayOf(start), end: dayOf(end), tx };
	if ((await collect(absences, days)).flat().some((a) => a.engineerId === engineerId))
		throw new Refused(m.trips_away());
	const until = occupiedUntil(row, stops, end);
	// Book the whole trip, including its depot leg and the gaps between appointments.
	const reserved = await tx
		.select({ info: trip })
		.from(tripOffer)
		.innerJoin(...tenantJoin(trip, tripOffer.tripId))
		.where(
			and(inTenant(tripOffer), eq(tripOffer.engineerId, engineerId), eq(tripOffer.accepted, true)),
		);
	if (reserved.length) {
		const routes = Map.groupBy(
			await itinerary(
				tx,
				reserved.map((r) => r.info.id),
			),
			(s) => s.tripId,
		);
		for (const { info } of reserved) {
			const visits = routes.get(info.id) ?? [];
			if (
				!visits.some(
					(s) =>
						s.status === "scheduled" || s.status === "on_the_way" || s.status === "in_progress",
				)
			)
				continue;
			const previous = windowOf(info, visits);
			if (
				previous.start &&
				previous.end &&
				Temporal.Instant.compare(previous.start, until) < 0 &&
				Temporal.Instant.compare(occupiedUntil(info, visits, previous.end), start) > 0
			)
				throw new Refused(m.trips_busy({ number: info.description }));
		}
	}
	const [busy] = await tx
		.select({ number: order.number })
		.from(order)
		.where(
			and(
				inTenant(order),
				worksOn(engineerId),
				inList(order.status, engineerWorkStatuses),
				notInList(
					order.id,
					stops.map((s) => s.id),
				),
				isNotNull(order.scheduledFor),
				lt(order.scheduledFor, until),
				or(gte(order.scheduledFor, start), gt(order.scheduledUntil, start)),
			),
		)
		.limit(1);
	if (busy) throw new Refused(m.trips_busy({ number: busy.number }));
}

/** Under the same write lock as the capacity, absence and ownership checks. */
export async function accept(id: number) {
	const numbers = await db.transaction(async (tx) => {
		const [found] = await tx
			.select({ entry: tripOffer, name: engineer.name, active: engineer.active })
			.from(tripOffer)
			.innerJoin(...tenantJoin(engineer, tripOffer.engineerId))
			.where(idInTenant(tripOffer, id));
		const { entry, name, active } = orNotFound(found, missing());
		if (!active || entry.accepted) throw new Refused(m.common_save_changed());
		const row = await get(tx, entry.tripId);
		const stops = await open(tx, row);
		if (entry.availability !== null && entry.availability !== availability(row, stops))
			throw new Refused(m.trips_stale());
		const { engineerId } = entry;
		await available(tx, engineerId, row, stops);
		const jobs = await tx
			.select({ id: order.id, number: order.number, lead: order.engineerId })
			.from(order)
			.where(
				idsInTenant(
					order,
					stops.map((s) => s.id),
				),
			);
		const colleagues = await colleaguesOf(
			jobs.map((j) => j.id),
			tx,
		);
		const days = new Map<string, number[]>();
		for (const stop of stops) {
			const { id, lead } = jobs.find((j) => j.id === stop.id)!;
			const when = stop.scheduledFor!.toZonedDateTimeISO(getTimeZone());
			const day = when.toPlainDate();
			const team = colleagues.filter((c) => c.orderId === id).map((c) => c.id);
			if (lead === null)
				await transitionOrder(tx, {
					verb: "plan",
					id,
					engineerId,
					day,
					time: when.toPlainTime().toString({ smallestUnit: "minute" }),
				});
			else if (lead !== engineerId && !team.includes(engineerId))
				await setOrderColleagues(tx, id, [...team, engineerId]);
			const key = day.toString();
			days.set(key, [...(days.get(key) ?? []), id]);
		}
		for (const [date, ids] of days)
			await sequenceTrip(tx, engineerId, Temporal.PlainDate.from(date), ids);
		await tx.update(tripOffer).set({ accepted: true }).where(idInTenant(tripOffer, id));
		await recordActivity(tx, {
			action: "accepted",
			subject: offerSubject(id, row.description),
			parent: parent(engineerId, name),
		});
		return jobs.map((j) => j.number);
	});
	for (const number of numbers) orderCommitted({ number });
}
