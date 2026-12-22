/**
 * The trips: a day's planning (trips, drivers, vehicles, KPIs), a trip made from a checked order
 * draft, and a load proposal approved by the planner. Every change is one transaction that logs
 * itself; an approval is checked again by the same rules that made the proposal
 * (`../planning.ts`), so the planner can't approve what the rules refuse.
 */
import { and, asc, gte, lt } from "drizzle-orm";

import { dayOf, startOfDay } from "#lib/dates.ts";
import { m } from "#lib/paraglide/messages.js";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, engineer } from "#lib/server/db/schema.ts";
import { nextNumber, type NumberTarget } from "#lib/server/numbering.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { isUnassigned, type PalletCondition, PALLET_PLACES } from "../model.ts";
import { checkAssignment, type Problem, proposeAssignments } from "../planning.ts";
import { transportDriver, transportStop, transportTrip, transportVehicle } from "./schema.ts";

/** Trip numbers: `R-20422`. */
const tripNumbers: NumberTarget = {
	format: { prefix: "R-", digits: 5 },
	table: transportTrip,
	column: transportTrip.number,
};

/** What a trip's own fleet costs per pallet, and what it earns, as the demo's estimate (cents). */
const OWN_COST_PER_PALLET = 3600;
const REVENUE_PER_PALLET = 5600;

const tripColumns = {
	id: transportTrip.id,
	number: transportTrip.number,
	customerId: transportTrip.customerId,
	customer: customer.name,
	reference: transportTrip.reference,
	status: transportTrip.status,
	driverId: transportTrip.driverId,
	vehicleId: transportTrip.vehicleId,
	execution: transportTrip.execution,
	carrier: transportTrip.carrier,
	pallets: transportTrip.pallets,
	condition: transportTrip.condition,
	startsAt: transportTrip.startsAt,
	endsAt: transportTrip.endsAt,
	loadedKm: transportTrip.loadedKm,
	emptyKm: transportTrip.emptyKm,
	fuelLitres: transportTrip.fuelLitres,
	revenueCents: transportTrip.revenueCents,
	costCents: transportTrip.costCents,
	source: transportTrip.source,
};

/** The tenant's drivers, with their names, and its vehicles. */
async function fleet() {
	const [drivers, vehicles] = await Promise.all([
		db
			.select({
				id: transportDriver.id,
				name: engineer.name,
				certificateUntil: transportDriver.certificateUntil,
			})
			.from(transportDriver)
			.innerJoin(...tenantJoin(engineer, transportDriver.engineerId))
			.where(inTenant(transportDriver))
			.orderBy(asc(transportDriver.id)),
		db
			.select({
				id: transportVehicle.id,
				plate: transportVehicle.plate,
				model: transportVehicle.model,
				palletPlaces: transportVehicle.palletPlaces,
			})
			.from(transportVehicle)
			.where(inTenant(transportVehicle))
			.orderBy(asc(transportVehicle.id)),
	]);
	return { drivers, vehicles };
}

/** The trips that start on `day`, earliest first, with their stops. */
async function tripsOn(day: Temporal.PlainDate) {
	const trips = await db
		.select(tripColumns)
		.from(transportTrip)
		.innerJoin(...tenantJoin(customer, transportTrip.customerId))
		.where(
			and(
				inTenant(transportTrip),
				gte(transportTrip.startsAt, startOfDay(day)),
				lt(transportTrip.startsAt, startOfDay(day.add({ days: 1 }))),
			),
		)
		.orderBy(asc(transportTrip.startsAt), asc(transportTrip.id));
	const stops = trips.length
		? await db
				.select({
					id: transportStop.id,
					tripId: transportStop.tripId,
					position: transportStop.position,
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
				.orderBy(asc(transportStop.tripId), asc(transportStop.position))
		: [];
	return trips.map((trip) => ({
		...trip,
		stops: stops.filter((stop) => stop.tripId === trip.id),
	}));
}

/** A day's planning: its trips, the fleet, and its KPI tiles. */
export async function planningOf(day: Temporal.PlainDate) {
	const [trips, { drivers, vehicles }] = await Promise.all([tripsOn(day), fleet()]);
	const driverName = new Map(drivers.map((driver) => [driver.id, driver.name]));
	const plate = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle.plate]));
	const listed = trips.map((trip) => ({
		...trip,
		driver: trip.driverId === null ? null : (driverName.get(trip.driverId) ?? null),
		vehicle: trip.vehicleId === null ? null : (plate.get(trip.vehicleId) ?? null),
		unassigned: isUnassigned(trip) && trip.execution === "own",
		needsDriver: isUnassigned(trip) && trip.execution === "own",
	}));
	return {
		day,
		trips: listed,
		drivers,
		vehicles,
		figures: {
			total: listed.length,
			done: listed.filter((trip) => trip.status === "done").length,
			onTheWay: listed.filter((trip) => trip.status === "on_the_way").length,
			delayed: listed.filter((trip) => trip.status === "delayed").length,
			unassigned: listed.filter((trip) => trip.unassigned).length,
		},
	};
}

/** A rule's refusal in words, for the planner. */
function problemText(problem: Problem, trips: readonly { id: number; number: string }[]) {
	const number = (id: number) => trips.find((trip) => trip.id === id)?.number ?? String(id);
	switch (problem.rule) {
		case "capacity":
			return m.transport_rule_capacity({
				pallets: String(problem.pallets),
				places: String(problem.places),
			});
		case "driver_busy":
			return m.transport_rule_driver_busy({ trip: number(problem.tripId) });
		case "vehicle_busy":
			return m.transport_rule_vehicle_busy({ trip: number(problem.tripId) });
		case "certificate":
			return m.transport_rule_certificate({ until: problem.until.toString() });
	}
}

/**
 * The load proposals for `day`'s trips without a driver: fixed code picks a driver and vehicle per
 * trip that passes every rule; a trip no one can take comes with why each driver couldn't.
 */
export async function proposalsFor(day: Temporal.PlainDate) {
	const planning = await planningOf(day);
	const { proposals, unplannable } = proposeAssignments(
		planning.trips,
		planning.drivers,
		planning.vehicles,
		day,
	);
	const trip = (id: number) => planning.trips.find((each) => each.id === id)!;
	const driver = (id: number) => planning.drivers.find((each) => each.id === id)!;
	const vehicle = (id: number) => planning.vehicles.find((each) => each.id === id)!;
	return {
		proposals: proposals.map((proposal) => {
			const { number, customer: customerName, pallets, startsAt, endsAt } = trip(proposal.tripId);
			const { name, certificateUntil } = driver(proposal.driverId);
			const passedOver = proposal.passedOver.map(({ driverId, problem }) => ({
				driver: driver(driverId).name,
				text: problemText(problem, planning.trips),
			}));
			const { plate, model, palletPlaces } = vehicle(proposal.vehicleId);
			return {
				...proposal,
				number,
				customer: customerName,
				pallets,
				startsAt,
				endsAt,
				driver: name,
				certificateUntil,
				vehicle: `${model} ${plate}`,
				passedOver,
				palletPlaces,
				// The checks it passed, as the planner reads them.
				checks: [
					m.transport_check_capacity({
						pallets: String(pallets),
						places: String(Math.min(palletPlaces, PALLET_PLACES)),
					}),
					m.transport_check_overlap(),
					m.transport_check_certificate({ until: certificateUntil.toString() }),
				],
			};
		}),
		unplannable: unplannable.map(({ tripId, reasons }) => ({
			tripId,
			number: trip(tripId).number,
			reasons: reasons.map(({ driverId, problem }) => ({
				driver: driver(driverId).name,
				text: problemText(problem, planning.trips),
			})),
		})),
	};
}

/**
 * Puts `driverId` and `vehicleId` on the trip `tripId`, as the planner approved its proposal: only
 * a trip still without a driver, and only when the rules allow it now (refused with why).
 */
export async function approveProposal(input: {
	tripId: number;
	driverId: number;
	vehicleId: number;
}) {
	await db.transaction(async (tx) => {
		const trip = orNotFound(
			(
				await tx
					.select(tripColumns)
					.from(transportTrip)
					.innerJoin(...tenantJoin(customer, transportTrip.customerId))
					.where(idInTenant(transportTrip, input.tripId))
			)[0],
			m.transport_trip_not_found(),
		);
		if (!isUnassigned(trip)) throw new Refused(m.transport_already_assigned({ trip: trip.number }));
		const [driver] = await tx
			.select({
				id: transportDriver.id,
				name: engineer.name,
				certificateUntil: transportDriver.certificateUntil,
			})
			.from(transportDriver)
			.innerJoin(...tenantJoin(engineer, transportDriver.engineerId))
			.where(idInTenant(transportDriver, input.driverId));
		const [vehicle] = await tx
			.select({
				id: transportVehicle.id,
				plate: transportVehicle.plate,
				palletPlaces: transportVehicle.palletPlaces,
			})
			.from(transportVehicle)
			.where(idInTenant(transportVehicle, input.vehicleId));
		if (!driver || !vehicle) throw new Refused(m.transport_unknown_driver_or_vehicle());

		const day = dayOf(trip.startsAt);
		const others = await tx
			.select({
				id: transportTrip.id,
				number: transportTrip.number,
				pallets: transportTrip.pallets,
				startsAt: transportTrip.startsAt,
				endsAt: transportTrip.endsAt,
				driverId: transportTrip.driverId,
				vehicleId: transportTrip.vehicleId,
			})
			.from(transportTrip)
			.where(
				and(
					inTenant(transportTrip),
					gte(transportTrip.startsAt, startOfDay(day.subtract({ days: 1 }))),
					lt(transportTrip.startsAt, startOfDay(day.add({ days: 1 }))),
				),
			);
		const problems = checkAssignment(
			{ ...trip, needsDriver: true },
			driver,
			vehicle,
			others.map((other) => ({ ...other, needsDriver: false })),
			day,
		);
		if (problems.length) {
			throw new Refused(problems.map((problem) => problemText(problem, others)).join(" "));
		}
		await tx
			.update(transportTrip)
			.set({ driverId: driver.id, vehicleId: vehicle.id })
			.where(idInTenant(transportTrip, trip.id));
		await recordActivity(tx, {
			action: "trip_assigned",
			subject: { type: "transport_trip", id: trip.id, label: trip.number },
			before: { driver: null, vehicle: null },
			after: { driver: driver.name, vehicle: vehicle.plate },
			note: m.transport_assigned_note(),
		});
	});
}

/** A checked order draft, as the planner confirms it: every field the trip needs. */
export interface TripDraft {
	customerId: number;
	reference: string | null;
	pallets: number;
	condition: PalletCondition;
	pickupName: string;
	pickupAddress: string | null;
	pickupAt: Temporal.Instant;
	deliveryName: string;
	deliveryAddress: string | null;
	deliveryAt: Temporal.Instant;
	notes: string | null;
	source: "email" | "manual";
}

/** Makes a trip with its two stops from a checked draft, unassigned; answers its number and day. */
export async function createTrip(draft: TripDraft) {
	if (Temporal.Instant.compare(draft.deliveryAt, draft.pickupAt) <= 0) {
		throw new Refused({ path: ["deliveryTime"], message: m.transport_delivery_before_pickup() });
	}
	if (draft.pallets > PALLET_PLACES) {
		throw new Refused({
			path: ["pallets"],
			message: m.transport_rule_capacity({
				pallets: String(draft.pallets),
				places: String(PALLET_PLACES),
			}),
		});
	}
	const { organizationId } = currentTenant();
	return db.transaction(async (tx) => {
		const [found] = await tx
			.select({ id: customer.id, name: customer.name })
			.from(customer)
			.where(idInTenant(customer, draft.customerId));
		if (!found)
			throw new Refused({ path: ["customerId"], message: m.transport_unknown_customer() });
		const number = await nextNumber(tx, tripNumbers);
		const hours = draft.deliveryAt.since(draft.pickupAt).total("hours");
		const loadedKm = Math.round(hours * 62);
		const fuelLitres = Math.round(loadedKm * 0.31);
		const [trip] = await tx
			.insert(transportTrip)
			.values({
				organizationId,
				number,
				customerId: found.id,
				reference: draft.reference,
				pallets: draft.pallets,
				condition: draft.condition,
				startsAt: draft.pickupAt,
				endsAt: draft.deliveryAt,
				loadedKm,
				emptyKm: Math.round(loadedKm * 0.12),
				fuelLitres,
				revenueCents: draft.pallets * REVENUE_PER_PALLET,
				costCents: draft.pallets * OWN_COST_PER_PALLET,
				source: draft.source,
				notes: draft.notes,
			})
			.returning({ id: transportTrip.id });
		await tx.insert(transportStop).values([
			{
				organizationId,
				tripId: trip.id,
				position: 1,
				kind: "load",
				name: draft.pickupName,
				address: draft.pickupAddress,
				plannedAt: draft.pickupAt,
				pallets: draft.pallets,
			},
			{
				organizationId,
				tripId: trip.id,
				position: 2,
				kind: "unload",
				name: draft.deliveryName,
				address: draft.deliveryAddress,
				plannedAt: draft.deliveryAt,
				pallets: draft.pallets,
			},
		]);
		await recordActivity(tx, {
			action: "created",
			subject: { type: "transport_trip", id: trip.id, label: number },
			note:
				draft.source === "email" ? m.transport_created_from_email({ customer: found.name }) : null,
		});
		return { number, day: dayOf(draft.pickupAt).toString() };
	});
}
