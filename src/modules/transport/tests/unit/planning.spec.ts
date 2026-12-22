import { describe, expect, test } from "vite-plus/test";

import {
	checkAssignment,
	type Driver,
	type PlannedTrip,
	proposeAssignments,
	type Vehicle,
} from "#modules/transport/planning.ts";

const day = Temporal.PlainDate.from("2026-12-10");
const at = (time: string) => Temporal.Instant.from(`2026-12-10T${time}:00Z`);

const trip = (
	id: number,
	from: string,
	to: string,
	extra: Partial<PlannedTrip> = {},
): PlannedTrip => ({
	id,
	pallets: 20,
	startsAt: at(from),
	endsAt: at(to),
	driverId: null,
	vehicleId: null,
	needsDriver: true,
	...extra,
});

const kees: Driver = { id: 1, name: "Kees Vos", certificateUntil: day.add({ days: 300 }) };
const anouk: Driver = { id: 2, name: "Anouk Smit", certificateUntil: day.add({ days: 300 }) };
const expired: Driver = {
	id: 0,
	name: "Jeroen Bakker",
	certificateUntil: day.subtract({ days: 1 }),
};
const daf: Vehicle = { id: 10, plate: "V-42-BTB", palletPlaces: 33 };
const small: Vehicle = { id: 11, plate: "BV-19-ZL", palletPlaces: 18 };

describe("checkAssignment", () => {
	test("allows a trip that fits, with a valid certificate and no overlap", () => {
		expect(checkAssignment(trip(1, "08:00", "12:00"), kees, daf, [], day)).toEqual([]);
	});

	test("refuses more pallets than the vehicle's places, and never above 33", () => {
		expect(
			checkAssignment(trip(1, "08:00", "12:00", { pallets: 20 }), kees, small, [], day),
		).toEqual([{ rule: "capacity", pallets: 20, places: 18 }]);
		const huge = { ...daf, palletPlaces: 40 };
		expect(
			checkAssignment(trip(1, "08:00", "12:00", { pallets: 34 }), kees, huge, [], day),
		).toEqual([{ rule: "capacity", pallets: 34, places: 33 }]);
	});

	test("refuses a driver whose certificate expired before the day, not on its last day", () => {
		expect(checkAssignment(trip(1, "08:00", "12:00"), expired, daf, [], day)).toEqual([
			{ rule: "certificate", until: day.subtract({ days: 1 }) },
		]);
		const lastDay = { ...expired, certificateUntil: day };
		expect(checkAssignment(trip(1, "08:00", "12:00"), lastDay, daf, [], day)).toEqual([]);
	});

	test("refuses a driver or vehicle on an overlapping trip; back to back is fine", () => {
		const other = trip(2, "10:00", "14:00", {
			driverId: kees.id,
			vehicleId: daf.id,
			needsDriver: false,
		});
		expect(checkAssignment(trip(1, "08:00", "12:00"), kees, daf, [other], day)).toEqual([
			{ rule: "driver_busy", tripId: 2 },
			{ rule: "vehicle_busy", tripId: 2 },
		]);
		expect(checkAssignment(trip(1, "06:00", "10:00"), kees, daf, [other], day)).toEqual([]);
	});
});

describe("proposeAssignments", () => {
	test("proposes the least busy driver who passes, in the smallest vehicle that fits", () => {
		const busy = trip(2, "06:00", "07:00", {
			driverId: kees.id,
			vehicleId: daf.id,
			needsDriver: false,
		});
		const open = trip(1, "13:00", "16:00", { pallets: 18 });
		const { proposals, unplannable } = proposeAssignments(
			[busy, open],
			[kees, anouk],
			[daf, small],
			day,
		);
		expect(unplannable).toEqual([]);
		expect(proposals).toEqual([
			{ tripId: 1, driverId: anouk.id, vehicleId: small.id, passedOver: [] },
		]);
	});

	test("passes over an expired certificate and says so", () => {
		const { proposals } = proposeAssignments(
			[trip(1, "13:00", "16:00")],
			[expired, kees],
			[daf],
			day,
		);
		expect(proposals).toEqual([
			{
				tripId: 1,
				driverId: kees.id,
				vehicleId: daf.id,
				passedOver: [
					{
						driverId: expired.id,
						problem: { rule: "certificate", until: expired.certificateUntil },
					},
				],
			},
		]);
	});

	test("counts each proposal for the next, so two proposals never clash", () => {
		const { proposals } = proposeAssignments(
			[trip(1, "08:00", "12:00"), trip(2, "09:00", "11:00")],
			[kees, anouk],
			[daf, { ...daf, id: 12, plate: "TR-804-K" }],
			day,
		);
		expect(proposals.map((p) => [p.tripId, p.driverId, p.vehicleId])).toEqual([
			[1, kees.id, daf.id],
			[2, anouk.id, 12],
		]);
	});

	test("leaves a trip no one can take unplanned, with each driver's reason", () => {
		const { proposals, unplannable } = proposeAssignments(
			[trip(1, "08:00", "12:00", { pallets: 25 })],
			[kees],
			[small],
			day,
		);
		expect(proposals).toEqual([]);
		expect(unplannable).toEqual([
			{
				tripId: 1,
				reasons: [{ driverId: kees.id, problem: { rule: "capacity", pallets: 25, places: 18 } }],
			},
		]);
	});

	test("never touches a trip that doesn't need a driver (a charter, an assigned one)", () => {
		const charter = trip(1, "08:00", "12:00", { needsDriver: false });
		expect(proposeAssignments([charter], [kees], [daf], day).proposals).toEqual([]);
	});
});
