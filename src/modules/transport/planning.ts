/**
 * The load planning's hard rules and its proposals: "AI proposes, the planner decides". Fixed,
 * pure code makes every proposal (`proposeAssignments()`) and checks every assignment
 * (`checkAssignment()`), the same function on the planner's approval as on the proposal, so a
 * proposal the rules refuse can't be approved. A model may only write the reason in words.
 *
 * The rules: a trip fits its vehicle (pallets ≤ its pallet places, at most `PALLET_PLACES`), a driver
 * and a vehicle are on one trip at a time (no overlap), and a driver whose certificate (code 95)
 * has expired by the trip's day drives nothing.
 */
import { PALLET_PLACES } from "./model.ts";

export interface PlannedTrip {
	id: number;
	pallets: number;
	startsAt: Temporal.Instant;
	endsAt: Temporal.Instant;
	driverId: number | null;
	vehicleId: number | null;
	/** Whether it waits for a driver of the own fleet (planned, not chartered, none yet). */
	needsDriver: boolean;
}

export interface Driver {
	id: number;
	name: string;
	/** The last day the driver's certificate is valid. */
	certificateUntil: Temporal.PlainDate;
}

export interface Vehicle {
	id: number;
	plate: string;
	palletPlaces: number;
}

/** Why an assignment is refused. */
export type Problem =
	| { rule: "capacity"; pallets: number; places: number }
	| { rule: "driver_busy"; tripId: number }
	| { rule: "vehicle_busy"; tripId: number }
	| { rule: "certificate"; until: Temporal.PlainDate };

const overlaps = (a: PlannedTrip, b: PlannedTrip) =>
	Temporal.Instant.compare(a.startsAt, b.endsAt) < 0 &&
	Temporal.Instant.compare(b.startsAt, a.endsAt) < 0;

/**
 * What's wrong with putting `driver` and `vehicle` on `trip`, given the other `trips` (with their
 * assignments) on `day`: nothing when it may be done.
 */
export function checkAssignment(
	trip: PlannedTrip,
	driver: Driver,
	vehicle: Vehicle,
	trips: readonly PlannedTrip[],
	day: Temporal.PlainDate,
): Problem[] {
	const problems: Problem[] = [];
	const places = Math.min(vehicle.palletPlaces, PALLET_PLACES);
	if (trip.pallets > places) problems.push({ rule: "capacity", pallets: trip.pallets, places });
	if (Temporal.PlainDate.compare(driver.certificateUntil, day) < 0) {
		problems.push({ rule: "certificate", until: driver.certificateUntil });
	}
	for (const other of trips) {
		if (other.id === trip.id || !overlaps(trip, other)) continue;
		if (other.driverId === driver.id) problems.push({ rule: "driver_busy", tripId: other.id });
		if (other.vehicleId === vehicle.id) problems.push({ rule: "vehicle_busy", tripId: other.id });
	}
	return problems;
}

export interface Proposal {
	tripId: number;
	driverId: number;
	vehicleId: number;
	/** The drivers ranked before the one proposed, with the first rule that stopped each. */
	passedOver: { driverId: number; problem: Problem }[];
}

/** A trip no driver and vehicle can take, with why the drivers were passed over. */
export interface Unplannable {
	tripId: number;
	/** Per driver, the first rule that stopped them (with the best-fitting vehicle). */
	reasons: { driverId: number; problem: Problem }[];
}

/**
 * Proposes a driver and a vehicle for each trip of `trips` without a driver, earliest first: the
 * driver with the fewest trips that day who passes every rule, in the smallest vehicle the load
 * fits. Each proposal counts for the next, so two proposals never clash. Deterministic: the same
 * state gives the same proposals.
 */
export function proposeAssignments(
	trips: readonly PlannedTrip[],
	drivers: readonly Driver[],
	vehicles: readonly Vehicle[],
	day: Temporal.PlainDate,
): { proposals: Proposal[]; unplannable: Unplannable[] } {
	const planned = trips.map((trip) => ({ ...trip }));
	const proposals: Proposal[] = [];
	const unplannable: Unplannable[] = [];
	const bySize = [...vehicles].sort((a, b) => a.palletPlaces - b.palletPlaces || a.id - b.id);
	const open = planned
		.filter((trip) => trip.needsDriver)
		.sort((a, b) => Temporal.Instant.compare(a.startsAt, b.startsAt) || a.id - b.id);

	for (const trip of open) {
		const load = (driver: Driver) => planned.filter((each) => each.driverId === driver.id).length;
		const ranked = [...drivers].sort((a, b) => load(a) - load(b) || a.id - b.id);
		const reasons: Unplannable["reasons"] = [];
		let found: Proposal | undefined;
		for (const driver of ranked) {
			let first: Problem | undefined;
			for (const vehicle of bySize) {
				const problems = checkAssignment(trip, driver, vehicle, planned, day);
				if (!problems.length) {
					found = {
						tripId: trip.id,
						driverId: driver.id,
						vehicleId: vehicle.id,
						passedOver: [...reasons],
					};
					break;
				}
				first = problems.find((problem) => problem.rule === "certificate") ?? first ?? problems[0];
			}
			if (found) break;
			if (first) reasons.push({ driverId: driver.id, problem: first });
		}
		if (found) {
			proposals.push(found);
			trip.driverId = found.driverId;
			trip.vehicleId = found.vehicleId;
			trip.needsDriver = false;
		} else {
			unplannable.push({ tripId: trip.id, reasons });
		}
	}
	return { proposals, unplannable };
}
