/**
 * The overview's and the dossiers' figures, from the central data: today's trips and fleet, the
 * warehouse's occupancy, each trip's CO2 estimate, and the week's revenue per department. Rates
 * and factors are the handbook's (`../model.ts`); none of it is a live feed.
 */
import { and, eq, gte, lt, sql } from "drizzle-orm";

import { mondayOf, startOfDay } from "#lib/dates.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";

import { co2Grams, departmentFigures } from "../model.ts";
import { transportPallet, transportTrip } from "./schema.ts";
import { planningOf } from "./trips.ts";
import { warehouseState } from "./warehouse.ts";

/** The dashboard of `day`: KPIs, vehicles with their trip, recent trips, warehouse capacity. */
export async function overviewOf(day: Temporal.PlainDate) {
	const [planning, warehouse] = await Promise.all([planningOf(day), warehouseState()]);
	const { trips } = planning;
	const loaded = trips.reduce((sum, trip) => sum + trip.loadedKm, 0);
	const driven = trips.reduce((sum, trip) => sum + trip.loadedKm + trip.emptyKm, 0);
	const late = trips.filter((trip) => trip.status === "delayed").length;
	const vehicles = planning.vehicles.map((vehicle) => {
		const own = trips.filter((trip) => trip.vehicleId === vehicle.id);
		const current =
			own.find((trip) => trip.status === "on_the_way" || trip.status === "delayed") ??
			own.find((trip) => trip.status === "planned") ??
			own.at(-1) ??
			null;
		return { ...vehicle, trip: current };
	});
	return {
		figures: {
			trips: trips.length,
			planned: trips.filter((trip) => trip.status === "planned").length,
			active: trips.filter((trip) => trip.status === "on_the_way" || trip.status === "delayed")
				.length,
			delayed: late,
			loadedKm: loaded,
			drivenKm: driven,
			onTime: trips.length ? (trips.length - late) / trips.length : 1,
		},
		trips,
		vehicles,
		zones: warehouse.zones,
	};
}

/** The dossiers: today's trips with how they're executed and their CO2, and the week's revenue. */
export async function dossiersOf(day: Temporal.PlainDate) {
	const monday = mondayOf(day);
	const [planning, week, stored] = await Promise.all([
		planningOf(day),
		db
			.select({
				execution: transportTrip.execution,
				revenueCents: transportTrip.revenueCents,
				costCents: transportTrip.costCents,
			})
			.from(transportTrip)
			.where(
				and(
					inTenant(transportTrip),
					gte(transportTrip.startsAt, startOfDay(monday)),
					lt(transportTrip.startsAt, startOfDay(monday.add({ days: 7 }))),
				),
			),
		db
			.select({ count: sql<number>`count(*)` })
			.from(transportPallet)
			.where(and(inTenant(transportPallet), eq(transportPallet.status, "stored"))),
	]);
	const days = day.since(monday).days + 1;
	const trips = planning.trips.map((trip) => ({ ...trip, co2Grams: co2Grams(trip.fuelLitres) }));
	return {
		trips,
		figures: {
			dossiers: trips.length,
			charters: trips.filter((trip) => trip.execution === "charter").length,
			co2Grams: trips.reduce((sum, trip) => sum + trip.co2Grams, 0),
			storedPallets: stored[0]?.count ?? 0,
		},
		departments: departmentFigures(week, stored[0]?.count ?? 0, days),
	};
}
