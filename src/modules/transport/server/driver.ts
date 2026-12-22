/**
 * The driver's app, in the engineer portal: their trips of today with the stops in order, the
 * arrival at a stop, and the proof of delivery (a name and a signature) that completes an unload;
 * the last one completes the trip. A driver reaches only the trips they drive (`driverTrips()`).
 */
import { and, asc, eq, gte, lt } from "drizzle-orm";

import { currentDay, startOfDay } from "#lib/dates.ts";
import { m } from "#lib/paraglide/messages.js";
import { recordActivity } from "#lib/server/activity/index.ts";
import { idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { driverTrips } from "./access.ts";
import { transportStop, transportTrip, transportVehicle } from "./schema.ts";

/** The signed-in driver's trips of today, earliest first, with their stops. */
export async function myTrips() {
	const today = currentDay();
	const trips = await db
		.select({
			id: transportTrip.id,
			number: transportTrip.number,
			status: transportTrip.status,
			customer: customer.name,
			pallets: transportTrip.pallets,
			startsAt: transportTrip.startsAt,
			vehicle: transportVehicle.plate,
		})
		.from(transportTrip)
		.innerJoin(...tenantJoin(customer, transportTrip.customerId))
		.leftJoin(...tenantJoin(transportVehicle, transportTrip.vehicleId))
		.where(
			and(
				inTenant(transportTrip),
				await driverTrips(),
				gte(transportTrip.startsAt, startOfDay(today)),
				lt(transportTrip.startsAt, startOfDay(today.add({ days: 1 }))),
			),
		)
		.orderBy(asc(transportTrip.startsAt));
	const stops = trips.length
		? await db
				.select({
					id: transportStop.id,
					tripId: transportStop.tripId,
					kind: transportStop.kind,
					name: transportStop.name,
					address: transportStop.address,
					plannedAt: transportStop.plannedAt,
					pallets: transportStop.pallets,
					arrivedAt: transportStop.arrivedAt,
					podName: transportStop.podName,
					podAt: transportStop.podAt,
				})
				.from(transportStop)
				.where(
					and(
						inTenant(transportStop),
						inList(
							transportStop.tripId,
							trips.map((trip) => trip.id),
						),
					),
				)
				.orderBy(asc(transportStop.position))
		: [];
	return trips.map((trip) => ({ ...trip, stops: stops.filter((s) => s.tripId === trip.id) }));
}

/** The stop `stopId` of one of the driver's trips, with its trip; a 400 for anyone else's. */
async function myStop(stopId: number) {
	const [found] = await db
		.select({
			id: transportStop.id,
			kind: transportStop.kind,
			name: transportStop.name,
			arrivedAt: transportStop.arrivedAt,
			podAt: transportStop.podAt,
			tripId: transportTrip.id,
			number: transportTrip.number,
			status: transportTrip.status,
		})
		.from(transportStop)
		.innerJoin(...tenantJoin(transportTrip, transportStop.tripId))
		.where(and(idInTenant(transportStop, stopId), await driverTrips()));
	if (!found) throw new Refused(m.transport_stop_not_found());
	return found;
}

/** The driver is at the stop: noted once, and the trip is on its way. */
export async function arrive(stopId: number) {
	const stop = await myStop(stopId);
	if (stop.arrivedAt) return;
	await db.transaction(async (tx) => {
		await tx
			.update(transportStop)
			.set({ arrivedAt: Temporal.Now.instant() })
			.where(idInTenant(transportStop, stop.id));
		if (stop.status === "planned") {
			await tx
				.update(transportTrip)
				.set({ status: "on_the_way" })
				.where(idInTenant(transportTrip, stop.tripId));
		}
		await recordActivity(tx, {
			action: "stop_arrived",
			subject: { type: "transport_trip", id: stop.tripId, label: stop.number },
			note: stop.name,
		});
	});
}

/**
 * The proof of delivery at an unload stop: who signed and their signature. The trip is done once
 * every unload stop has one.
 */
export async function signDelivery(input: { stopId: number; name: string; signature: string }) {
	const stop = await myStop(input.stopId);
	if (stop.kind !== "unload") throw new Refused(m.transport_pod_only_unload());
	if (stop.podAt) throw new Refused(m.transport_pod_already());
	await db.transaction(async (tx) => {
		const now = Temporal.Now.instant();
		await tx
			.update(transportStop)
			.set({
				podName: input.name,
				podSignature: input.signature,
				podAt: now,
				arrivedAt: stop.arrivedAt ?? now,
			})
			.where(idInTenant(transportStop, stop.id));
		const open = await tx
			.select({ id: transportStop.id, podAt: transportStop.podAt })
			.from(transportStop)
			.where(
				and(
					inTenant(transportStop),
					eq(transportStop.tripId, stop.tripId),
					eq(transportStop.kind, "unload"),
				),
			);
		const done = open.every((each) => each.id === stop.id || each.podAt !== null);
		if (done) {
			await tx
				.update(transportTrip)
				.set({ status: "done" })
				.where(idInTenant(transportTrip, stop.tripId));
		}
		await recordActivity(tx, {
			action: "trip_delivered",
			subject: { type: "transport_trip", id: stop.tripId, label: stop.number },
			before: { podName: null, status: stop.status },
			after: { podName: input.name, status: done ? "done" : stop.status },
			note: stop.name,
		});
	});
}
