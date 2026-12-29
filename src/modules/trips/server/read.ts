import {
	and,
	asc,
	desc,
	eq,
	exists,
	gte,
	isNotNull,
	lt,
	not,
	or,
	type SQL,
	sql,
} from "drizzle-orm";

import { directionsTo, siteAddressLine } from "#lib/customers/index.ts";
import { workSitesOf } from "#lib/orders/server/index.ts";
import {
	engineerOrders,
	engineersOwn,
	inTenant,
	sameTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList, notInList } from "#lib/server/db/parameters.ts";
import { customer, engineer, order } from "#lib/server/db/schema.ts";

import { linkedDepots } from "./depots.ts";
import { availability, itinerary, stateOf, type Trip, windowOf } from "./itinerary.ts";
import { trip, tripOffer, tripStop } from "./schema.ts";

export const choices = () =>
	db
		.select({ id: order.id, number: order.number, name: customer.name, at: order.scheduledFor })
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.where(
			and(
				inTenant(order),
				inList(order.status, ["quote", "scheduled"]),
				isNotNull(order.scheduledFor),
			),
		)
		.orderBy(asc(order.scheduledFor), asc(order.id));

/** Resolve the meeting site, first unit or customer's only site, only for orders still visible. */
async function destinations(ids: number[], field: boolean) {
	const jobs = await db
		.select({
			id: order.id,
			name: customer.name,
			number: order.number,
		})
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.where(and(inList(order.id, ids), field ? await engineerOrders() : inTenant(order)));
	const places = await workSitesOf(jobs.map((j) => j.id));
	return new Map(
		jobs.map((j) => {
			const site = places.get(j.id)?.meeting;
			return [
				j.id,
				{
					name: j.name,
					number: j.number,
					place: site ? siteAddressLine(site) : null,
					url: site ? directionsTo(site) : null,
				},
			];
		}),
	);
}
/** How long a trip that's over stays among the recent ones, in days. */
const RECENT = 30;
/** How many older trips a page has. */
const PAGE = 20;

/**
 * The trips that are open or recent: with sign-ups open, every stop still there and not cancelled (as
 * `stateOf()` has it) and work still to do, or with a visit or the arrival in the last `RECENT` days
 * or yet to come.
 */
function current() {
	const since = Temporal.Now.instant().subtract({ hours: RECENT * 24 });
	const ofTrip = () => and(sameTenant(tripStop, trip), eq(tripStop.tripId, trip.id));
	const stop = (which: SQL) =>
		exists(
			db
				.select({ id: tripStop.id })
				.from(tripStop)
				.innerJoin(...tenantJoin(order, tripStop.orderId))
				.where(and(ofTrip(), which)),
		);
	return or(
		and(
			eq(trip.closed, false),
			eq(trip.stopCount, sql`(select count(*) from ${tripStop} where ${ofTrip()})`),
			not(stop(eq(order.status, "cancelled"))),
			stop(notInList(order.status, ["completed", "invoiced"])),
		),
		// A trip without an arrival of its own has null here, which `not` would keep null.
		sql`coalesce(${gte(trip.endsAt, since)}, 0)`,
		stop(gte(order.scheduledFor, since)),
	)!;
}

/**
 * The office's board: the open and recent trips, or with `before` (a trip's id) a page of the older
 * ones, the newest first. `older` is the `before` of the next page, if there are more.
 */
export async function board(before?: number) {
	if (before) {
		const rows = await tripsWhere(and(not(current()), lt(trip.id, before)), PAGE + 1);
		const page = rows.slice(0, PAGE);
		return {
			trips: await present(page, false),
			older: rows.length > PAGE ? page.at(-1)!.id : null,
		};
	}
	const [rows, [newest]] = await Promise.all([
		tripsWhere(current()),
		tripsWhere(not(current()), 1),
	]);
	return { trips: await present(rows, false), older: newest ? newest.id + 1 : null };
}

/** The open and recent trips an engineer can join or is on. */
export const ownBoard = async () => present(await tripsWhere(current()), true);

const tripsWhere = (which: SQL | undefined, limit = -1) =>
	db
		.select()
		.from(trip)
		.where(and(inTenant(trip), which))
		.orderBy(desc(trip.id))
		.limit(limit);

/** The trips as the boards show them, with their crew and stops: of an engineer (`field`), theirs. */
async function present(rows: Trip[], field: boolean) {
	const ids = rows.map((row) => row.id);
	const [stops, links] = await Promise.all([itinerary(db, ids), linkedDepots(ids)]);
	const visits = Map.groupBy(stops, (s) => s.tripId);
	const depots = Map.groupBy(links, (l) => l.tripId);
	const counts = Map.groupBy(
		await db
			.select({ tripId: tripOffer.tripId })
			.from(tripOffer)
			.where(and(inTenant(tripOffer), inList(tripOffer.tripId, ids), eq(tripOffer.accepted, true))),
		(o) => o.tripId,
	);
	const people = Map.groupBy(
		await db
			.select({
				id: tripOffer.id,
				tripId: tripOffer.tripId,
				accepted: tripOffer.accepted,
				availability: tripOffer.availability,
				name: engineer.name,
				specialty: engineer.specialty,
				active: engineer.active,
			})
			.from(tripOffer)
			.innerJoin(...tenantJoin(engineer, tripOffer.engineerId))
			.where(
				and(
					inTenant(tripOffer),
					inList(tripOffer.tripId, ids),
					field ? await engineersOwn(tripOffer.engineerId) : undefined,
				),
			)
			.orderBy(asc(engineer.name)),
		(o) => o.tripId,
	);
	const trips = rows
		.map((row) => {
			const jobs = visits.get(row.id) ?? [];
			const count = counts.get(row.id)?.length ?? 0;
			const window = availability(row, jobs);
			const crew = (people.get(row.id) ?? []).map(({ availability, ...worker }) => ({
				...worker,
				stale: !worker.accepted && availability !== null && availability !== window,
			}));
			const state = stateOf(row, jobs, count);
			return { row, state, crew, count, jobs, show: !field || crew.some((c) => c.accepted) };
		})
		.filter((t) => !field || t.state === "open" || t.crew.length);
	const places = await destinations(
		trips.flatMap((t) => (t.show ? t.jobs.map((j) => j.id) : [])),
		field,
	);
	return trips.map(({ row, state, crew, count, jobs, show }) => {
		const bases = depots.get(row.id);
		const stops = show
			? jobs.flatMap((j) => {
					const place = places.get(j.id);
					return place
						? [{ ...place, position: j.position, status: j.status, at: j.scheduledFor }]
						: [];
				})
			: [];
		const next = stops.find((s) => s.status === "scheduled" || s.status === "on_the_way");
		return {
			id: row.id,
			description: row.description,
			required: row.required,
			count,
			state,
			crew,
			stops,
			next,
			stopCount: row.stopCount,
			window: availability(row, jobs),
			...windowOf(row, jobs),
			startPlace:
				bases?.find((l) => l.side === "start")?.name ??
				row.startPlace ??
				stops.find((s) => s.position === 1)?.place,
			endPlace:
				bases?.find((l) => l.side === "end")?.name ??
				row.endPlace ??
				stops.find((s) => s.position === row.stopCount)?.place,
		};
	});
}
