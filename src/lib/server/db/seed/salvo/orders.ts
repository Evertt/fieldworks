/**
 * Salvo Connect's orders over the past year and the coming weeks: per site, its half-yearly visit
 * to all its docks, a yearly inspection ("keuring") and a maintenance visit in turn, the next ones
 * planned; the breakdowns of single assets (the Wheel-Loks most, which trucks run into), some
 * followed by a repair, a few open now; the new site's installation; and a couple of quotes. In
 * Dutch, deterministic for a seeded `faker`, relative to when the seed runs.
 */
import type { Faker } from "@faker-js/faker";

import type { OrderPriority, OrderStatus, OrderType } from "#lib/models.ts";
import { formatCode } from "#lib/numbering.ts";

import { specialtyOf } from "../categories.ts";
import { DAY, HOUR, MINUTE, now, today } from "../clock.ts";
import type { SalvoCustomer, SalvoSite } from "./customers.ts";
import { HERO_CUSTOMER } from "./customers.ts";
import type { generateSalvoEngineers } from "./engineers.ts";
import type { SalvoCategory, SalvoUnit } from "./equipment.ts";

type Engineer = ReturnType<typeof generateSalvoEngineers>[number];

const faults: Record<SalvoCategory, string[]> = {
	salvo_cabinet: [
		"Schakelkast geeft storing op de deursensor",
		"Noodstop schakelkast blijft actief, dock geblokkeerd",
		"Display SCP-paneel blijft zwart",
		"Sleutel laat zich niet uitnemen uit de schakelkast",
		"Schakelkast offline in Salvo Connect, geen communicatie",
		"Beacon op de schakelkast knippert niet meer",
	],
	wheel_lok: [
		"Wheel-Lok vergrendelt niet, wielsensor ziet geen wiel",
		"Wheel-Lok klemt bij het terugzetten",
		"Wielkeg aangereden door vrachtwagen, arm verbogen",
		"Wheel-Lok geeft vrij terwijl de vrachtwagen nog staat",
		"Rail van de Wheel-Lok los in de vloer",
	],
	key_interlock: [
		"Sleuteloverdracht blokkeert, sleutel komt niet vrij",
		"Interlock geeft de dockdeur vrij zonder sleutel",
		"Sleutelcilinder stroef, sleutel draait niet",
		"Sleutel kwijt, dock niet te gebruiken",
	],
	dock_light: [
		"Verkeerslicht blijft op rood staan",
		"Groen licht brandt niet meer",
		"Verkeerslicht knippert continu",
		"Lichtkap gebroken na aanrijding",
	],
};

const repairs: Record<SalvoCategory, string[]> = {
	salvo_cabinet: [
		"Deursensor schakelkast vervangen",
		"Noodstopknop vervangen en dock vrijgegeven",
		"Besturingsprint SCP vervangen",
		"Communicatiemodule Salvo Connect vervangen",
		"Sleutelschakelaar schakelkast vervangen",
	],
	wheel_lok: [
		"Wielsensor Wheel-Lok vervangen",
		"Arm Wheel-Lok vervangen na aanrijding",
		"Scharnier en veer Wheel-Lok vervangen",
		"Rail Wheel-Lok opnieuw verankerd",
	],
	key_interlock: [
		"Sleutelcilinder interlock vervangen",
		"Reservesleutel gecodeerd en uitgegeven",
		"Interlock opnieuw afgesteld en getest",
	],
	dock_light: [
		"LED-module verkeerslicht vervangen",
		"Lichtkap en LED's vervangen",
		"Bekabeling verkeerslicht hersteld",
	],
};

/** Breakdowns per asset per year, by kind. */
const breakdownRate: Record<SalvoCategory, number> = {
	wheel_lok: 0.7,
	salvo_cabinet: 0.45,
	dock_light: 0.35,
	key_interlock: 0.3,
};

/** How long before the visit an order comes in, in hours. */
const leadHours: Record<"urgent" | OrderType, [number, number]> = {
	urgent: [1, 4],
	breakdown: [2, 36],
	repair: [2 * 24, 10 * 24],
	maintenance: [14 * 24, 40 * 24],
	inspection: [14 * 24, 40 * 24],
	installation: [30 * 24, 60 * 24],
	survey: [3 * 24, 10 * 24],
	project: [30 * 24, 60 * 24],
	damage: [24, 5 * 24],
	other: [2 * 24, 10 * 24],
};

/** Another day's midnight than today's. */
const dayAt = (offset: number) =>
	new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
/** Christmas and New Year's Day, when nobody plans a visit. */
const holidays = ["12-25", "12-26", "1-1"];
const isWorkingDay = (offset: number) => {
	const date = dayAt(offset);
	return (
		![0, 6].includes(date.getDay()) &&
		!holidays.includes(`${date.getMonth() + 1}-${date.getDate()}`)
	);
};
/** The working day `offset` days from today, or the last one before it. */
const onWorkingDay = (offset: number) => {
	while (!isWorkingDay(offset)) offset--;
	return offset;
};
/** The working day `offset` days from today, or the first one after it. */
const nextWorkingDay = (offset: number) => {
	while (!isWorkingDay(offset)) offset++;
	return offset;
};
/** The day a date is on, as an offset from today. */
const offsetOf = (date: Date) => Math.round((date.getTime() - today.getTime()) / DAY);
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Days between a site's visits: half a year. */
const VISIT_INTERVAL = 182;

interface Draft {
	customer: SalvoCustomer;
	site: SalvoSite;
	units: SalvoUnit[];
	type: OrderType;
	priority: OrderPriority;
	description: string;
	day: number;
	laborHours: number;
	/** Not planned yet: came in this many hours ago. */
	quoteHoursAgo?: number;
	/** Came in this many days ago, whatever its lead time. */
	createdDaysAgo?: number;
	fixed?: boolean;
}

/** Planned work on a single asset in the coming weeks, by kind. */
const plannedWork: Record<SalvoCategory, { type: OrderType; description: string }> = {
	salvo_cabinet: {
		type: "other",
		description: "Firmware-update SCP-paneel en koppeling met Salvo Connect testen",
	},
	wheel_lok: { type: "repair", description: "Preventieve vervanging wielsensor Wheel-Lok" },
	key_interlock: {
		type: "repair",
		description: "Reservesleutels coderen en sleutelregister bijwerken",
	},
	dock_light: { type: "repair", description: "LED-module verkeerslicht vervangen" },
};

/**
 * The work order check's demo (`checkWorkOrder()`): jobs finished in the last working days, with
 * the engineer's notes (`salvoNotes()`). One is fine, one booked far more hours than such a job
 * takes without saying why, and one left a worn part that needs a follow-up order.
 */
const demoChecks: {
	customer: string;
	unit: string;
	engineer: string;
	type: OrderType;
	priority: OrderPriority;
	description: string;
	/** The working day it was done, from today (or the last before it), and when. */
	day: number;
	time: string;
	laborHours: number;
	notes: string[];
}[] = [
	{
		customer: HERO_CUSTOMER,
		unit: "Wheel-Lok Dock 04",
		engineer: "Joost van der Linden",
		type: "repair",
		priority: "normal",
		description: "Wielsensor Wheel-Lok Dock 04 vervangen",
		day: -1,
		time: "08:00",
		laborHours: 1.5,
		notes: [
			"Wielsensor vervangen door nieuw exemplaar. Werking getest met drie vrachtwagens: Wheel-Lok vergrendelt en geeft correct vrij. Klant akkoord, dock weer in gebruik.",
		],
	},
	{
		customer: "Flevo Fresh Logistics",
		unit: "Dockverkeerslicht Dock 02",
		engineer: "Sven de Graaf",
		type: "repair",
		priority: "normal",
		description: "LED-module dockverkeerslicht Dock 02 vervangen",
		day: -2,
		time: "07:30",
		laborHours: 7.5,
		notes: ["LED-module vervangen. Werkt weer."],
	},
	{
		customer: "Transportbedrijf Kuipers",
		unit: "Wheel-Lok Dock 02",
		engineer: "Joost van der Linden",
		type: "breakdown",
		priority: "high",
		description: "Wheel-Lok Dock 02 klemt bij het terugzetten, dock niet vrij te geven",
		day: -1,
		time: "13:00",
		laborHours: 2,
		notes: [
			"Wheel-Lok losgemaakt, scharnier gereinigd en gesmeerd: werkt voorlopig weer. Scharnierbus en retourveer zijn sterk versleten, dit is een tijdelijke oplossing.",
			"Advies aan klant: scharnierset en retourveer binnen 4 weken vervangen, anders loopt de Wheel-Lok weer vast en geeft de dock niet vrij. Contactpersoon is akkoord met een offerte.",
		],
	},
];

/**
 * The notes on the work order check's demo orders, as their engineers wrote them when they were
 * done (without an author: the seed has no engineer's account for every engineer).
 */
export function salvoNotes(
	orders: readonly { id: number; description: string; completedAt: Date | null }[],
) {
	return demoChecks.flatMap((check) => {
		const done = orders.find((one) => one.description === check.description);
		if (!done?.completedAt) return [];
		return check.notes.map((text, i) => ({
			orderId: done.id,
			userId: null,
			text,
			createdAt: new Date(done.completedAt!.getTime() - (check.notes.length - i) * 2 * MINUTE),
		}));
	});
}

/** Salvo Connect's orders (oldest first, ids from 1), like `generateOrders`'. */
export function generateSalvoOrders(
	faker: Faker,
	{
		customers,
		sites,
		units,
		engineers,
	}: {
		customers: SalvoCustomer[];
		sites: SalvoSite[];
		units: SalvoUnit[];
		engineers: Engineer[];
	},
) {
	const customerOf = new Map(customers.map((customer) => [customer.id, customer]));
	const drafts: Draft[] = [];
	const unitsAt = Map.groupBy(units, (unit) => unit.siteId);

	// --- Each site's visits: a keuring and a maintenance visit in turn, every half year ------
	for (const site of sites) {
		const own = unitsAt.get(site.id) ?? [];
		if (!own.length) continue;
		const customer = customerOf.get(site.customerId)!;
		const installed = offsetOf(own[0].installedAt);
		// The pitch's distribution centre has its yearly keuring in two weeks.
		const hero = customer.name === HERO_CUSTOMER;
		const first = hero ? 13 - 2 * VISIT_INTERVAL : -365 + faker.number.int({ min: 0, max: 181 });
		for (let k = 0, day = first; day <= 40; k++, day += VISIT_INTERVAL) {
			const on = onWorkingDay(day);
			if (on < installed + 30 || on < -365) continue;
			const type: OrderType = k % 2 === 0 ? "inspection" : "maintenance";
			drafts.push({
				customer,
				site,
				units: own,
				type,
				priority: "normal",
				description:
					type === "inspection"
						? "Jaarlijkse keuring Salvo dock safety (NEN-EN-ISO 14119), alle docks"
						: "Halfjaarlijks onderhoud Salvo dock safety, alle docks",
				day: on,
				laborHours: Math.max(
					2,
					Math.round(own.length * (type === "inspection" ? 0.4 : 0.5) * 4) / 4,
				),
				// Its keuring was agreed with the customer only days ago: after the demo engineer's own
				// inspection (`demoEngineerWork` takes the first), so it stays where it's planned.
				createdDaysAgo: hero && on > 0 ? 3 : undefined,
				fixed: true,
			});
		}
		// A site that's new this year: its installation, over the days its docks took.
		if (installed > -365) {
			const docks = new Set(own.map((unit) => unit.location)).size;
			drafts.push({
				customer,
				site,
				units: own,
				type: "installation",
				priority: "normal",
				description: `Installatie Salvo dock safety docks 01-${String(docks).padStart(2, "0")} en ingebruikname in Salvo Connect`,
				day: onWorkingDay(installed),
				laborHours: docks * 6,
				fixed: true,
			});
		}
	}

	// --- Breakdowns of single assets, and the repairs some need --------------------------------
	for (const unit of units) {
		const customer = customerOf.get(unit.customerId)!;
		const site = sites.find((each) => each.id === unit.siteId)!;
		const from = Math.max(-365, offsetOf(unit.installedAt) + 30);
		if (from >= 0) continue;
		const rate = breakdownRate[unit.category];
		let count = 0;
		while (count < 4 && faker.datatype.boolean(rate / (1 + rate))) count++;
		for (let n = 0; n < count; n++) {
			const day = onWorkingDay(faker.number.int({ min: from, max: 0 }));
			const urgent = faker.datatype.boolean(0.12);
			drafts.push({
				customer,
				site,
				units: [unit],
				type: "breakdown",
				priority: urgent
					? "urgent"
					: faker.helpers.weightedArrayElement<OrderPriority>([
							{ value: "normal", weight: 45 },
							{ value: "high", weight: 55 },
						]),
				description: faker.helpers.arrayElement(faults[unit.category]),
				day,
				laborHours: faker.number.float({ min: 1, max: 3, multipleOf: 0.25 }),
			});
			if (faker.datatype.boolean(0.45)) {
				let later = day + faker.number.int({ min: 3, max: 12 });
				while (!isWorkingDay(later)) later++;
				if (later > 35) continue;
				drafts.push({
					customer,
					site,
					units: [unit],
					type: "repair",
					priority: faker.helpers.arrayElement<OrderPriority>(["normal", "normal", "high"]),
					description: faker.helpers.arrayElement(repairs[unit.category]),
					day: later,
					laborHours: faker.number.float({ min: 1, max: 4, multipleOf: 0.25 }),
				});
			}
		}
	}

	// --- A few fixed ones: what came in today, and work being prepared --------------------------
	const customer = (name: string) => customers.find((each) => each.name === name)!;
	const firstSite = (owner: SalvoCustomer) => sites.find((each) => each.customerId === owner.id)!;
	const unitNamed = (owner: SalvoCustomer, name: string) =>
		units.find((unit) => unit.customerId === owner.id && unit.name === name)!;
	const rijnmond = customer("Rijnmond Expeditie B.V.");
	const venlo = customer("Koelhuis Venlo Logistiek B.V.");
	const leeuwen = customer("Van Leeuwen Distributie B.V.");
	const brabant = customer("Brabant Cross-Dock B.V.");
	const hero = customer(HERO_CUSTOMER);
	drafts.push(
		{
			customer: rijnmond,
			site: firstSite(rijnmond),
			units: [unitNamed(rijnmond, "Wheel-Lok Dock 03")],
			type: "breakdown",
			priority: "high",
			description: "Wielkeg aangereden door vrachtwagen, arm verbogen",
			day: 0,
			laborHours: 2,
			quoteHoursAgo: 2,
			fixed: true,
		},
		{
			customer: venlo,
			site: firstSite(venlo),
			units: [unitNamed(venlo, "Salvo schakelkast Dock 02")],
			type: "breakdown",
			priority: "normal",
			description: "Schakelkast offline in Salvo Connect, geen communicatie",
			day: 0,
			laborHours: 1.5,
			quoteHoursAgo: 5,
			fixed: true,
		},
		{
			customer: leeuwen,
			site: firstSite(leeuwen),
			units: [],
			type: "survey",
			priority: "normal",
			description: "Opname uitbreiding Salvo dock safety naar vier extra docks",
			day: nextWorkingDay(8),
			laborHours: 1.5,
			fixed: true,
		},
		{
			customer: hero,
			site: firstSite(hero),
			units: [],
			type: "project",
			priority: "normal",
			description: "Uitbreiding docks 11-12 met Salvo schakelkast, Wheel-Lok en verkeerslicht",
			day: 30,
			laborHours: 16,
			quoteHoursAgo: 50,
			fixed: true,
		},
		{
			// The demo engineer's inspection (the first planned one, `demoEngineerWork`), of one asset.
			customer: brabant,
			site: firstSite(brabant),
			units: [unitNamed(brabant, "Salvo schakelkast Dock 03")],
			type: "inspection",
			priority: "normal",
			description: "Opleverkeuring schakelkast Dock 03 na vervanging besturingsprint",
			day: nextWorkingDay(2),
			laborHours: 1,
			createdDaysAgo: 25,
			fixed: true,
		},
	);

	// --- Planned work on single assets in the coming weeks ------------------------------------
	for (const unit of faker.helpers.arrayElements(units, 14)) {
		const { type, description } = plannedWork[unit.category];
		drafts.push({
			customer: customerOf.get(unit.customerId)!,
			site: sites.find((each) => each.id === unit.siteId)!,
			units: [unit],
			type,
			priority: "normal",
			description,
			day: nextWorkingDay(faker.number.int({ min: 1, max: 25 })),
			laborHours: faker.number.float({ min: 0.75, max: 2.5, multipleOf: 0.25 }),
		});
	}

	// --- Engineers and times -------------------------------------------------------------------
	const taken = new Map<string, number[]>();
	const jobsOf = (engineer: Engineer, day: number) => {
		const key = `${engineer.id}/${day}`;
		if (!taken.has(key)) taken.set(key, []);
		return taken.get(key)!;
	};
	const pickEngineer = (category: SalvoCategory | undefined, day: number) => {
		const specialty = category ? specialtyOf(category) : "electrical";
		const own = engineers.filter((engineer) => engineer.specialty === specialty);
		const pool = own.length ? own : engineers;
		const fewest = Math.min(...pool.map((engineer) => jobsOf(engineer, day).length));
		return faker.helpers.arrayElement(
			pool.filter((engineer) => jobsOf(engineer, day).length === fewest),
		);
	};
	const windows = ["07:30", "10:00", "12:30", "14:30"].map(minutesOf);

	const placed = drafts
		.toSorted((a, b) => a.day - b.day || Number(b.fixed ?? false) - Number(a.fixed ?? false))
		.map((draft) => {
			if (draft.quoteHoursAgo !== undefined) {
				const createdAt = new Date(now.getTime() - draft.quoteHoursAgo * HOUR);
				return { draft, engineer: null, scheduledFor: null, createdAt };
			}
			const engineer = pickEngineer(draft.units[0]?.category, draft.day);
			const jobs = jobsOf(engineer, draft.day);
			const urgent = draft.priority === "urgent";
			const minutes = urgent
				? faker.number.int({ min: 32, max: 60 }) * 15
				: windows[Math.min(jobs.length, windows.length - 1)] +
					faker.number.int({ min: 0, max: 2 }) * 15;
			jobs.push(minutes);
			const scheduledFor = new Date(dayAt(draft.day).getTime() + minutes * MINUTE);
			const [min, max] = leadHours[urgent ? "urgent" : draft.type];
			const lead = faker.number.float({ min, max }) * HOUR;
			const createdAt =
				draft.createdDaysAgo !== undefined
					? new Date(now.getTime() - draft.createdDaysAgo * DAY)
					: new Date(
							Math.max(
								Math.min(
									scheduledFor.getTime() - lead,
									now.getTime() - faker.number.int({ min: 5, max: 120 }) * MINUTE,
								),
								draft.customer.createdAt.getTime() + DAY,
							),
						);
			return { draft, engineer, scheduledFor, createdAt };
		});

	const orders = placed.map(({ draft, engineer, scheduledFor, createdAt }) => {
		let status: OrderStatus = "quote";
		let completedAt: Date | null = null;
		if (scheduledFor) {
			const hours = draft.laborHours;
			const end = new Date(
				scheduledFor.getTime() +
					(hours <= 8 ? hours * HOUR : (Math.ceil(hours / 8) * 24 - 16) * HOUR),
			);
			if (scheduledFor > now) status = "scheduled";
			else if (!draft.fixed && faker.datatype.boolean(0.03)) status = "cancelled";
			else if (end > now) status = "in_progress";
			else {
				status = "completed";
				completedAt = new Date(end.getTime() + faker.number.int({ min: 0, max: 45 }) * MINUTE);
			}
		}
		return {
			customerId: draft.customer.id,
			equipmentIds: draft.units.map((unit) => unit.id),
			engineerId: engineer?.id ?? null,
			type: draft.type,
			status,
			priority: draft.priority,
			description: draft.description,
			scheduledFor,
			completedAt,
			laborHours: draft.laborHours,
			createdAt,
		};
	});

	// --- The work order check's demo: three jobs finished in the last days (`demoChecks`) --------
	// Made without the faker, so the rest stays as it was.
	for (const check of demoChecks) {
		const owner = customer(check.customer);
		const unit = unitNamed(owner, check.unit);
		const day = onWorkingDay(check.day);
		const scheduledFor = new Date(dayAt(day).getTime() + minutesOf(check.time) * MINUTE);
		const completedAt = new Date(scheduledFor.getTime() + check.laborHours * HOUR + 20 * MINUTE);
		orders.push({
			customerId: owner.id,
			equipmentIds: [unit.id],
			engineerId: engineers.find((engineer) => engineer.name === check.engineer)!.id,
			type: check.type,
			status: "completed",
			priority: check.priority,
			description: check.description,
			scheduledFor,
			completedAt,
			laborHours: check.laborHours,
			createdAt: new Date(scheduledFor.getTime() - 2 * DAY),
		});
	}

	return orders
		.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
		.map((o, i) => ({
			id: i + 1,
			number: formatCode("order", i + 1, o.createdAt.getFullYear()),
			...o,
		}));
}

/**
 * Sets the assets' status from the orders, in place: an open breakdown or repair puts an asset out
 * of service (urgent) or makes it need service.
 */
export function updateSalvoEquipmentStatus(
	units: { id: number; status: SalvoUnit["status"] }[],
	orders: ReturnType<typeof generateSalvoOrders>,
) {
	for (const o of orders) {
		if (!["quote", "scheduled", "in_progress"].includes(o.status)) continue;
		if (!["breakdown", "repair"].includes(o.type)) continue;
		for (const id of o.equipmentIds) {
			const unit = units[id - 1];
			if (o.priority === "urgent") unit.status = "out_of_service";
			else if (unit.status === "operational") unit.status = "needs_service";
		}
	}
}
