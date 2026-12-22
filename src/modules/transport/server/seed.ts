/**
 * The transport module's demo data, AMEX Logistics's only (the handbook's sample, Figuur 1–6): its
 * fleet (33 pallet places, and one small truck), its drivers (the tenant's engineers; Jeroen
 * Bakker's certificate has expired, so the rules pass him over), today's trips as the mockup's
 * planning has them (R-20421 Plus Retail and R-20417 Jumbo still without a driver), the week's
 * earlier trips for the weekly report, and the depot's 192 locations with its stock (zones A–D at
 * about 83, 60, 38 and 25%), three announced pallets and a few scans. Fixed data, relative to when
 * the seed runs.
 */
import { asc, eq } from "drizzle-orm";

import { demoOrganizations } from "#lib/server/db/demo.ts";
import { insertRows } from "#lib/server/db/parameters.ts";
import { customer, engineer } from "#lib/server/db/schema.ts";
import { HOUR, MINUTE, today } from "#lib/server/db/seed/clock.ts";
import { defineSeed } from "#lib/server/db/seed/module-seed.ts";
import { toDay, toMoment } from "#lib/server/db/seed/temporal.ts";

import { type Execution, type StopKind, type TripStatus, zones } from "../model.ts";
import {
	transportDriver,
	transportLocation,
	transportPallet,
	transportScan,
	transportStop,
	transportTrip,
	transportVehicle,
} from "./schema.ts";

const vehicles = [
	{ plate: "V-42-BTB", model: "DAF XF", palletPlaces: 33 },
	{ plate: "TR-804-K", model: "Scania R450", palletPlaces: 33 },
	{ plate: "VL-217-X", model: "Volvo FH", palletPlaces: 33 },
	{ plate: "BX-472-K", model: "DAF XF", palletPlaces: 33 },
	{ plate: "MN-330-P", model: "MAN TGX", palletPlaces: 33 },
	{ plate: "AC-118-R", model: "Mercedes Actros", palletPlaces: 33 },
	{ plate: "BV-19-ZL", model: "DAF LF", palletPlaces: 18 },
];

/** At `hh:mm` on the day `days` from today. */
const at = (time: string, days = 0) => {
	const [h, m] = time.split(":").map(Number);
	return toMoment(new Date(today.getTime() + days * 24 * HOUR + h * HOUR + m * MINUTE));
};

const depot = { name: "Depot Lelystad", address: "Pascallaan 70, Lelystad" };

interface SeedTrip {
	number: string;
	customer: string;
	status: TripStatus;
	driver: string | null;
	vehicle: string | null;
	execution?: Execution;
	carrier?: string;
	pallets: number;
	days?: number;
	from: string;
	to: string;
	km: [loaded: number, empty: number, fuel: number];
	money: [revenue: number, cost: number];
	stops: {
		kind: StopKind;
		name: string;
		address: string;
		time: string;
		pallets: number;
		arrived?: boolean;
		pod?: string;
	}[];
}

const todaysTrips: SeedTrip[] = [
	{
		number: "R-20414",
		customer: "Hendrix Foods",
		status: "done",
		driver: "Fatima El Amrani",
		vehicle: "MN-330-P",
		pallets: 16,
		from: "05:15",
		to: "10:30",
		km: [226, 38, 84],
		money: [85700, 55700],
		stops: [
			{ kind: "load", ...depot, time: "05:15", pallets: 16, arrived: true },
			{
				kind: "unload",
				name: "Hendrix DC Veghel",
				address: "Corridor 12, Veghel",
				time: "08:40",
				pallets: 16,
				arrived: true,
				pod: "M. van Dijk",
			},
		],
	},
	{
		number: "R-20418",
		customer: "Hendrix Foods",
		status: "on_the_way",
		driver: "Kees Vos",
		vehicle: "V-42-BTB",
		pallets: 22,
		from: "06:30",
		to: "11:20",
		km: [312, 41, 108],
		money: [124000, 81200],
		stops: [
			{ kind: "load", ...depot, time: "06:30", pallets: 22, arrived: true },
			{
				kind: "unload",
				name: "Hendrix DC Veghel",
				address: "Corridor 12, Veghel",
				time: "09:10",
				pallets: 10,
				arrived: true,
				pod: "R. Hendrix",
			},
			{
				kind: "unload",
				name: "Jumbo DC Nieuwegein",
				address: "Ravenswade 4, Nieuwegein",
				time: "11:20",
				pallets: 12,
			},
		],
	},
	{
		number: "24-0817",
		customer: "Coolblue",
		status: "on_the_way",
		driver: "Ricardo Mertens",
		vehicle: "BX-472-K",
		pallets: 28,
		from: "06:00",
		to: "14:25",
		km: [264, 18, 92],
		money: [146000, 90500],
		stops: [
			{ kind: "load", ...depot, time: "06:00", pallets: 28, arrived: true },
			{
				kind: "unload",
				name: "Coolblue Tilburg",
				address: "Kraaivenstraat 21, Tilburg",
				time: "14:25",
				pallets: 28,
			},
		],
	},
	{
		number: "R-20420",
		customer: "Bol Logistics",
		status: "delayed",
		driver: "Daan Hoek",
		vehicle: "VL-217-X",
		pallets: 26,
		from: "07:30",
		to: "13:05",
		km: [188, 22, 71],
		money: [114000, 92200],
		stops: [
			{ kind: "load", ...depot, time: "07:30", pallets: 26, arrived: true },
			{
				kind: "unload",
				name: "Bol Logistics Waalwijk",
				address: "Mechie Trommelenweg 1, Waalwijk",
				time: "13:05",
				pallets: 26,
			},
		],
	},
	{
		number: "R-20419",
		customer: "Vredestein Logistics",
		status: "planned",
		driver: "Anouk Smit",
		vehicle: "TR-804-K",
		pallets: 20,
		from: "08:00",
		to: "12:40",
		km: [205, 30, 74],
		money: [97000, 63000],
		stops: [
			{ kind: "load", ...depot, time: "08:00", pallets: 20 },
			{
				kind: "unload",
				name: "Vredestein Enschede",
				address: "Ir. E.L.C. Schiffstraat 370, Enschede",
				time: "12:40",
				pallets: 20,
			},
		],
	},
	{
		number: "R-20415",
		customer: "Albert Heijn DC",
		status: "done",
		driver: null,
		vehicle: null,
		execution: "charter",
		carrier: "Flevo Charters",
		pallets: 14,
		from: "06:15",
		to: "09:45",
		km: [118, 20, 44],
		money: [79800, 57400],
		stops: [
			{ kind: "load", ...depot, time: "06:15", pallets: 14, arrived: true },
			{
				kind: "unload",
				name: "Albert Heijn DC Zwolle",
				address: "Lippestraat 2, Zwolle",
				time: "09:45",
				pallets: 14,
				arrived: true,
				pod: "J. Kramer",
			},
		],
	},
	{
		number: "R-20421",
		customer: "Plus Retail",
		status: "planned",
		driver: null,
		vehicle: null,
		pallets: 18,
		from: "13:30",
		to: "16:10",
		km: [96, 14, 36],
		money: [102900, 67900],
		stops: [
			{ kind: "load", ...depot, time: "13:30", pallets: 18 },
			{
				kind: "unload",
				name: "Plus DC Woerden",
				address: "Parallelweg 1, Woerden",
				time: "16:10",
				pallets: 18,
			},
		],
	},
	{
		number: "R-20417",
		customer: "Jumbo DC Nieuwegein",
		status: "planned",
		driver: null,
		vehicle: null,
		pallets: 24,
		from: "14:30",
		to: "17:45",
		km: [84, 12, 31],
		money: [118000, 84000],
		stops: [
			{ kind: "load", ...depot, time: "14:30", pallets: 24 },
			{
				kind: "unload",
				name: "Jumbo DC Nieuwegein",
				address: "Ravenswade 4, Nieuwegein",
				time: "17:45",
				pallets: 24,
			},
		],
	},
];

/** The week's earlier trips, all done, for the weekly report. */
function earlierTrips(): SeedTrip[] {
	const customers = [
		"Hendrix Foods",
		"Coolblue",
		"Plus Retail",
		"Bol Logistics",
		"Vredestein Logistics",
		"Albert Heijn DC",
		"Jumbo DC Nieuwegein",
	];
	const drivers = ["Kees Vos", "Anouk Smit", "Daan Hoek", "Ricardo Mertens", "Fatima El Amrani"];
	const trips: SeedTrip[] = [];
	const weekday = (today.getDay() + 6) % 7; // Monday 0
	let n = 20400;
	for (let back = Math.max(weekday, 1); back >= 1; back--) {
		for (let i = 0; i < 3 && n < 20414; i++) {
			const charter = n % 6 === 3;
			const pallets = 14 + ((n * 7) % 19);
			const customer = customers[n % customers.length];
			trips.push({
				number: `R-${n}`,
				customer,
				status: "done",
				driver: charter ? null : drivers[(n + i) % drivers.length],
				vehicle: charter ? null : vehicles[i].plate,
				execution: charter ? "charter" : "own",
				carrier: charter ? "Van der Meer Transport" : undefined,
				pallets,
				days: -back,
				from: ["06:00", "09:30", "13:00"][i],
				to: ["09:30", "12:45", "16:30"][i],
				km: [150 + pallets * 4, 20, 50 + pallets],
				money: [pallets * 5600, charter ? pallets * 3800 : pallets * 3600],
				stops: [
					{ kind: "load", ...depot, time: ["06:00", "09:30", "13:00"][i], pallets, arrived: true },
					{
						kind: "unload",
						name: customer,
						address: "",
						time: ["09:30", "12:45", "16:30"][i],
						pallets,
						arrived: true,
						pod: "Ontvangst",
					},
				],
			});
			n++;
		}
	}
	return trips;
}

const customersOrder = [
	"Coolblue",
	"Bol Logistics",
	"Plus Retail",
	"Vredestein Logistics",
	"Hendrix Foods",
	"Albert Heijn DC",
	"Jumbo DC Nieuwegein",
];

export default defineSeed({
	async run({ tx, tenants, count }) {
		for (const tenant of tenants) {
			// The demo data is AMEX Logistics's; SHLTR, which has every module, gets none of it.
			if (tenant.id !== demoOrganizations.amex.id) continue;
			const organizationId = tenant.id;
			const engineers = await tx
				.select({ id: engineer.id, name: engineer.name })
				.from(engineer)
				.where(eq(engineer.organizationId, organizationId))
				.orderBy(asc(engineer.id));
			const customerRows = await tx
				.select({ id: customer.id, name: customer.name })
				.from(customer)
				.where(eq(customer.organizationId, organizationId));
			const customerId = (name: string) => customerRows.find((c) => c.name === name)!.id;

			const vehicleRows = await tx
				.insert(transportVehicle)
				.values(vehicles.map((v) => ({ ...v, organizationId })))
				.returning({ id: transportVehicle.id, plate: transportVehicle.plate });
			const driverRows = await tx
				.insert(transportDriver)
				.values(
					engineers.map((e, i) => ({
						organizationId,
						engineerId: e.id,
						certificateUntil:
							e.name === "Jeroen Bakker"
								? toDay(today).subtract({ days: 20 })
								: toDay(today).add({ days: 200 + i * 150 }),
					})),
				)
				.returning({ id: transportDriver.id, engineerId: transportDriver.engineerId });
			const driverId = (name: string | null) => {
				if (!name) return null;
				const e = engineers.find((each) => each.name === name)!;
				return driverRows.find((d) => d.engineerId === e.id)!.id;
			};
			const vehicleId = (plate: string | null) =>
				plate ? vehicleRows.find((v) => v.plate === plate)!.id : null;

			const trips = [...earlierTrips(), ...todaysTrips];
			const tripRows = await tx
				.insert(transportTrip)
				.values(
					trips.map((t) => ({
						organizationId,
						number: t.number,
						customerId: customerId(t.customer),
						reference: `PO-${88000 + (Number(t.number.replace(/\D/g, "")) % 400)}`,
						status: t.status,
						driverId: driverId(t.driver),
						vehicleId: vehicleId(t.vehicle),
						execution: t.execution ?? "own",
						carrier: t.carrier ?? null,
						pallets: t.pallets,
						startsAt: at(t.from, t.days),
						endsAt: at(t.to, t.days),
						loadedKm: t.km[0],
						emptyKm: t.km[1],
						fuelLitres: t.km[2],
						revenueCents: t.money[0],
						costCents: t.money[1],
					})),
				)
				.returning({ id: transportTrip.id, number: transportTrip.number });
			const stops = trips.flatMap((t) => {
				const id = tripRows.find((r) => r.number === t.number)!.id;
				return t.stops.map((s, i) => ({
					organizationId,
					tripId: id,
					position: i + 1,
					kind: s.kind,
					name: s.name,
					address: s.address || null,
					plannedAt: at(s.time, t.days),
					pallets: s.pallets,
					arrivedAt: s.arrived ? at(s.time, t.days) : null,
					podName: s.pod ?? null,
					podAt: s.pod ? at(s.time, t.days).add({ minutes: 25 }) : null,
				}));
			});
			await insertRows(tx, transportStop, stops);

			// The depot: 4 zones × 4 aisles × 12 places.
			const locations = zones.flatMap((zone) =>
				Array.from({ length: 48 }, (_, i) => ({
					organizationId,
					zone,
					code: `${zone}-${String(Math.floor(i / 12) + 1).padStart(2, "0")}-${String((i % 12) + 1).padStart(2, "0")}`,
				})),
			);
			const locationRows: { id: number; code: string; zone: string }[] = [];
			for (let i = 0; i < locations.length; i += 40) {
				locationRows.push(
					...(await tx
						.insert(transportLocation)
						.values(locations.slice(i, i + 40))
						.returning({
							id: transportLocation.id,
							code: transportLocation.code,
							zone: transportLocation.zone,
						})),
				);
			}
			const filled: Record<string, number> = { A: 40, B: 29, C: 18, D: 12 };
			const stored = zones.flatMap((zone) =>
				locationRows.filter((l) => l.zone === zone).slice(0, filled[zone]),
			);
			const pallets = stored.map((location, i) => ({
				organizationId,
				barcode: `00871234400001${String(803 + i * 3).padStart(3, "0")}`,
				customerId: customerId(customersOrder[i % customersOrder.length]),
				condition: (i % 9 === 4 ? "chilled" : "dry") as "chilled" | "dry",
				weightKg: 380 + ((i * 37) % 420),
				colli: 24 + ((i * 11) % 48),
				status: "stored" as const,
				locationId: location.id,
				storedAt: at("07:00", -((i % 9) + 1)),
			}));
			const announced = [
				{
					barcode: "008712344401951",
					customer: "Hendrix Foods",
					condition: "frozen" as const,
					weightKg: 640,
					colli: 48,
				},
				{
					barcode: "008712344401952",
					customer: "Plus Retail",
					condition: "dry" as const,
					weightKg: 520,
					colli: 60,
				},
				{
					barcode: "008712344401953",
					customer: "Coolblue",
					condition: "dry" as const,
					weightKg: 410,
					colli: 22,
				},
			].map(({ customer, ...p }) => ({
				...p,
				organizationId,
				customerId: customerId(customer),
				status: "announced" as const,
			}));
			await insertRows(tx, transportPallet, [...pallets, ...announced]);
			const scans = pallets.slice(-4).map((p, i) => ({
				organizationId,
				at: at("07:00").add({ minutes: i * 6 }),
				userName: "Jaap Wisse",
				barcode: p.barcode,
				from: "Dock 2",
				to: stored[stored.length - 4 + i].code,
				outcome: "ok" as const,
			}));
			await insertRows(tx, transportScan, scans);
			count("transportTrips", tripRows);
			count("transportPallets", pallets);
		}
	},
});
