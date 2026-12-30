import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { getTimeZone } from "#lib/dates.ts";
import { appointment } from "#lib/orders/index.ts";
import {
	engineerAvailability,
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
	optionalId,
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
	engineersOwn,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { insertRows } from "#lib/server/db/parameters.ts";
import { depot, engineer, order } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { sequenceTrip } from "#modules/schedule/api/sequence.server.ts";

import { availability, itinerary, stateOf, windowOf, timing, type Trip } from "./itinerary.ts";
import { trip, tripDepot, tripOffer, tripStop } from "./schema.ts";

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
	startDepotId: v.optional(optionalId(), ""),
	endDepotId: v.optional(optionalId(), ""),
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
	return appointment(day, time);
}
export async function create({
	stops,
	startDepotId,
	endDepotId,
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
		const links = [
			{ side: "start" as const, depotId: startDepotId },
			{ side: "end" as const, depotId: endDepotId },
		].flatMap(({ side, depotId }) => (depotId === null ? [] : [{ side, depotId }]));
		const depotIds = [...new Set(links.map((link) => link.depotId))];
		const depots = depotIds.length
			? await tx
					.select({ id: depot.id, name: depot.name })
					.from(depot)
					.where(idsInTenant(depot, depotIds))
			: [];
		if (depots.length !== depotIds.length) throw new Refused(m.common_save_changed());
		const [row] = await tx
			.insert(trip)
			.values({
				...values,
				// Keep the original meeting point as text if the depot is later removed.
				startPlace: depots.find((d) => d.id === startDepotId)?.name ?? values.startPlace,
				endPlace: depots.find((d) => d.id === endDepotId)?.name ?? values.endPlace,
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
		await insertRows(
			tx,
			tripDepot,
			links.map((link) => ({ organizationId, tripId: row.id, ...link })),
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
		const after = { closed: true };
		await tx.update(trip).set(after).where(idInTenant(trip, id));
		await recordActivity(tx, { action: "cancelled", subject: subject(row), before: row, after });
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
	const check = await engineerAvailability(
		{ tx, from: start, until: end, engineerIds: [engineerId] },
		stops.map((s) => s.id),
	);
	const { absent, busy } = check(engineerId, start, end);
	if (absent) throw new Refused(m.trips_away());
	if (busy) throw new Refused(m.trips_busy({ number: busy }));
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
		const after = { accepted: true };
		await tx.update(tripOffer).set(after).where(idInTenant(tripOffer, id));
		await recordActivity(tx, {
			action: "accepted",
			subject: offerSubject(id, row.description),
			parent: parent(engineerId, name),
			before: entry,
			after,
		});
		return jobs.map((j) => j.number);
	});
	for (const number of numbers) orderCommitted({ number });
}
