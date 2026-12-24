import { and, asc, desc, eq, isNotNull } from "drizzle-orm";

import { directionsTo, siteAddressLine } from "#lib/customers/index.ts";
import { listedUnitsOf } from "#lib/orders/server/index.ts";
import {
	engineerOrders,
	engineersOwn,
	inTenant,
	sameTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, customerSite, engineer, order, orderSite } from "#lib/server/db/schema.ts";

import { availability, itinerary, stateOf, windowOf } from "./itinerary.ts";
import { trip, tripOffer } from "./schema.ts";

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

const address = {
	id: customerSite.id,
	address: customerSite.address,
	postalCode: customerSite.postalCode,
	city: customerSite.city,
	country: customerSite.country,
};

/** Resolve the meeting site, first unit or customer's only site, only for orders still visible. */
async function destinations(ids: number[], field: boolean) {
	const jobs = await db
		.select({
			id: order.id,
			customerId: order.customerId,
			name: customer.name,
			number: order.number,
			siteId: orderSite.siteId,
		})
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.leftJoin(orderSite, and(sameTenant(orderSite, order), eq(orderSite.orderId, order.id)))
		.where(and(inList(order.id, ids), field ? await engineerOrders() : inTenant(order)));
	const units = await listedUnitsOf(
		jobs.map((j) => j.id),
		{ columns: { site: address } },
	);
	const sites = Map.groupBy(
		await db
			.select({ ...address, customerId: customerSite.customerId })
			.from(customerSite)
			.where(
				and(
					inTenant(customerSite),
					inList(
						customerSite.customerId,
						jobs.map((j) => j.customerId),
					),
				),
			),
		(s) => s.customerId,
	);
	return new Map(
		jobs.map((j) => {
			const list = sites.get(j.customerId) ?? [];
			const site =
				list.find((s) => s.id === j.siteId) ??
				units.get(j.id)?.[0]?.site ??
				(list.length === 1 ? list[0] : null);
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
export async function board(field: boolean) {
	const rows = await db.select().from(trip).where(inTenant(trip)).orderBy(desc(trip.id));
	const visits = Map.groupBy(await itinerary(db), (s) => s.tripId);
	const counts = Map.groupBy(
		await db
			.select({ tripId: tripOffer.tripId })
			.from(tripOffer)
			.where(and(inTenant(tripOffer), eq(tripOffer.accepted, true))),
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
			.where(and(inTenant(tripOffer), field ? await engineersOwn(tripOffer.engineerId) : undefined))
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
			startPlace: row.startPlace ?? stops.find((s) => s.position === 1)?.place,
			endPlace: row.endPlace ?? stops.find((s) => s.position === row.stopCount)?.place,
		};
	});
}
