/**
 * The AMEX Logistics demo tenant's core data: the haulier and warehouse at Depot Lelystad
 * (Pascallaan) of SOLOFY Connect's developer handbook, whose transport and warehouse are the
 * transport module's (its trips, fleet and pallets are that module's seed). Here only what the core
 * holds: its customers (the handbook's shippers, one site each) and its drivers, who are its
 * engineers so they sign in to the engineer portal. No units and no service orders. Fixed data,
 * relative to when the seed runs.
 */
import type { Faker } from "@faker-js/faker";

import { formatCode } from "#lib/numbering.ts";

import { addDays, now } from "../clock.ts";
import type { DemoProfile, TenantData } from "../tenant.ts";

/** The handbook's customers: name, city, street. */
const shippers: [name: string, city: string, address: string, postalCode: string][] = [
	["Hendrix Foods", "Veghel", "Industrieweg 4", "5462 GX"],
	["Vredestein Logistics", "Enschede", "Ir. E.L.C. Schiffstraat 370", "7547 RD"],
	["Bol Logistics", "Waalwijk", "Mechie Trommelenweg 1", "5145 ND"],
	["Coolblue", "Tilburg", "Kraaivenstraat 21", "5048 AB"],
	["Plus Retail", "Woerden", "Parallelweg 1", "3446 CA"],
	["Albert Heijn DC", "Zwolle", "Lippestraat 2", "8028 PJ"],
	["Jumbo DC Nieuwegein", "Nieuwegein", "Ravenswade 4", "3439 LD"],
];

/** The drivers, Kees Vos first (the demo driver's account, the organization's first engineer). */
const drivers = [
	"Kees Vos",
	"Anouk Smit",
	"Daan Hoek",
	"Ricardo Mertens",
	"Fatima El Amrani",
	"Jeroen Bakker",
];

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** AMEX Logistics's core data, ids from 1. */
export function generateAmexTenant(faker: Faker) {
	// Its only module (transport) picks no data by profile; no other module's seed runs for it.
	const profile: DemoProfile = "fieldworks";
	const customers = shippers.map(([name, city], i) => ({
		id: i + 1,
		code: formatCode("customer", i + 1),
		name,
		contactName: faker.person.fullName(),
		email: `planning@${slug(name)}.example`,
		phone: `0${faker.string.numeric(2)}-${faker.string.numeric(7)}`,
		city,
		country: "Netherlands" as const,
		segment: "enterprise" as const,
		createdAt: addDays(now, -400 - i * 30),
	}));
	const sites = shippers.map(([name, city, address, postalCode], i) => ({
		id: i + 1,
		customerId: i + 1,
		name: `${name.replace(/ DC.*$/, "")} ${city}`,
		address,
		postalCode,
		city,
		country: "Netherlands",
		contactName: null,
		contactPhone: null,
		contactEmail: null,
		contactChannel: null,
		preferredDay: null,
		slotStart: null,
		slotEnd: null,
		priority: "normal" as const,
		accessNotes: null,
		createdAt: customers[i].createdAt,
	}));
	const engineers = drivers.map((name, i) => {
		const [first, ...rest] = name.toLowerCase().split(" ");
		return {
			id: i + 1,
			name,
			email: `${first}.${rest.join("")}@amex.example`,
			phone: `06 ${faker.string.numeric(8)}`,
			specialty: "mechanical" as const,
			region: "Flevoland",
			hourlyRate: 4200,
			active: true,
			hiredAt: addDays(now, -900 + i * 90),
		};
	});
	const data: TenantData = {
		profile,
		customers,
		engineers,
		equipments: [],
		orders: [],
		modules: {},
	};
	return {
		data,
		placed: { sites, units: new Map<number, { siteId: number; location: string | null }>() },
	};
}
