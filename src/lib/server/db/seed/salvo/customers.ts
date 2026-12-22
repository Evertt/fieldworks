/**
 * Salvo Connect's customers and their sites: made-up Dutch distribution and logistics companies
 * whose loading docks have Castell's Salvo dock safety, which SHLTR installs and services in the
 * Benelux. Distributiecentrum Lelystad first: the pitch's example of one distribution centre with
 * 20 Salvo assets (ten docks, each with its control cabinet and Wheel-Lok). The others have 5 to 30
 * assets over one or two sites. All addresses and contacts are made up (`.example`).
 */
import type { ContactChannel, CustomerSegment, SitePriority, Weekday } from "#lib/models.ts";
import { formatCode } from "#lib/numbering.ts";

import { addDays, now } from "../clock.ts";

/**
 * What a site's docks have: `standard` a control cabinet (SCP) and a Wheel-Lok per dock; `full`
 * also a key-exchange interlock and a dock traffic light; `lights` only a Wheel-Lok and a light.
 */
export type DockKit = "standard" | "full" | "lights";

/** A site of a customer, with its docks. */
interface FixedSite {
	name: string;
	address: string;
	postalCode: string;
	city: string;
	contactName?: string;
	contactPhone?: string;
	contactEmail?: string;
	contactChannel?: ContactChannel;
	preferredDay?: Weekday;
	slot?: [string, string];
	priority?: SitePriority;
	accessNotes?: string;
	/** Its docks with Salvo, numbered from 01. */
	docks: number;
	kit: DockKit;
	/** How many months ago Salvo went in at its docks. */
	installedMonthsAgo: number;
}

interface FixedCustomer {
	name: string;
	segment: CustomerSegment;
	contactName: string;
	email: string;
	phone: string;
	yearsAgo: number;
	sites: FixedSite[];
}

/** The pitch's distribution centre, with its 20 Salvo assets. */
export const HERO_CUSTOMER = "Distributiecentrum Lelystad";

const fixedCustomers: FixedCustomer[] = [
	{
		name: HERO_CUSTOMER,
		segment: "enterprise",
		contactName: "E. Kramer",
		email: "facilitair@dclelystad.example",
		phone: "0320-284410",
		yearsAgo: 2.5,
		sites: [
			{
				name: "Lelystad",
				address: "Larserpoortweg 30",
				postalCode: "8218 NK",
				city: "Lelystad",
				contactName: "Esther Kramer",
				contactPhone: "06 21437781",
				contactEmail: "facilitair@dclelystad.example",
				contactChannel: "portal",
				preferredDay: "tuesday",
				slot: ["06:00", "14:00"],
				priority: "high",
				accessNotes:
					"Melden bij de portiersloge; hesje en veiligheidsschoenen verplicht. Docks 01-05 niet blokkeren tussen 05:00 en 09:00.",
				docks: 10,
				kit: "standard",
				installedMonthsAgo: 26,
			},
		],
	},
	{
		name: "Rijnmond Expeditie B.V.",
		segment: "enterprise",
		contactName: "M. de Koning",
		email: "technischedienst@rijnmondexpeditie.example",
		phone: "010-4296630",
		yearsAgo: 3,
		sites: [
			{
				name: "Waalhaven",
				address: "Waalhaven Zuidzijde 12",
				postalCode: "3089 JH",
				city: "Rotterdam",
				contactName: "Mark de Koning",
				contactPhone: "06 50918842",
				contactChannel: "email",
				preferredDay: "wednesday",
				slot: ["07:00", "15:00"],
				priority: "high",
				accessNotes: "Toegangspas aanvragen bij de receptie; legitimatie meenemen.",
				docks: 5,
				kit: "full",
				installedMonthsAgo: 34,
			},
			{
				name: "Moerdijk",
				address: "Middenweg 21",
				postalCode: "4782 PM",
				city: "Moerdijk",
				contactChannel: "phone",
				docks: 5,
				kit: "lights",
				installedMonthsAgo: 18,
			},
		],
	},
	{
		name: "Koelhuis Venlo Logistiek B.V.",
		segment: "enterprise",
		contactName: "R. Peeters",
		email: "facilitair@koelhuisvenlo.example",
		phone: "077-3207715",
		yearsAgo: 2,
		sites: [
			{
				name: "Venlo",
				address: "Celsiusweg 8",
				postalCode: "5928 PR",
				city: "Venlo",
				contactName: "Rob Peeters",
				contactPhone: "06 13355820",
				contactChannel: "whatsapp",
				preferredDay: "thursday",
				slot: ["08:00", "16:00"],
				accessNotes: "Vriesdocks: maximaal 20 minuten werken, daarna opwarmen.",
				docks: 6,
				kit: "standard",
				installedMonthsAgo: 22,
			},
			{
				name: "Roermond",
				address: "Mijnheerkensweg 33",
				postalCode: "6041 TA",
				city: "Roermond",
				contactChannel: "email",
				docks: 6,
				kit: "standard",
				installedMonthsAgo: 14,
			},
		],
	},
	{
		name: "Flevo Fresh Logistics",
		segment: "mid_market",
		contactName: "S. Visser",
		email: "s.visser@flevofresh.example",
		phone: "036-5318840",
		yearsAgo: 2,
		sites: [
			{
				name: "Almere",
				address: "Damsluisweg 70",
				postalCode: "1332 EJ",
				city: "Almere",
				contactName: "Sanne Visser",
				contactPhone: "06 48820137",
				contactChannel: "phone",
				slot: ["06:00", "13:00"],
				docks: 4,
				kit: "full",
				installedMonthsAgo: 20,
			},
		],
	},
	{
		name: "Van Leeuwen Distributie B.V.",
		segment: "mid_market",
		contactName: "T. van Leeuwen",
		email: "info@vanleeuwendistributie.example",
		phone: "013-4672290",
		yearsAgo: 1.5,
		sites: [
			{
				name: "Tilburg",
				address: "Kraaivenstraat 19",
				postalCode: "5048 AB",
				city: "Tilburg",
				contactChannel: "email",
				preferredDay: "monday",
				slot: ["07:30", "16:00"],
				accessNotes: "Bel 15 minuten voor aankomst, dan staat het hek open.",
				docks: 6,
				kit: "standard",
				installedMonthsAgo: 16,
			},
		],
	},
	{
		name: "Brabant Cross-Dock B.V.",
		segment: "mid_market",
		contactName: "L. Smits",
		email: "planning@brabantcrossdock.example",
		phone: "073-6411820",
		yearsAgo: 1,
		sites: [
			{
				name: "'s-Hertogenbosch",
				address: "De Rietvelden 44",
				postalCode: "5222 AR",
				city: "'s-Hertogenbosch",
				contactName: "Luuk Smits",
				contactPhone: "06 31190473",
				contactChannel: "whatsapp",
				docks: 5,
				kit: "standard",
				// New: its installation is in the year's orders.
				installedMonthsAgo: 4,
			},
		],
	},
	{
		name: "Groothandel De Kempen",
		segment: "small_business",
		contactName: "J. Hendriks",
		email: "inkoop@groothandeldekempen.example",
		phone: "040-2531178",
		yearsAgo: 2,
		sites: [
			{
				name: "Eindhoven",
				address: "Esp 260",
				postalCode: "5633 AC",
				city: "Eindhoven",
				contactChannel: "phone",
				docks: 4,
				kit: "lights",
				installedMonthsAgo: 19,
			},
		],
	},
	{
		name: "Transportbedrijf Kuipers",
		segment: "small_business",
		contactName: "H. Kuipers",
		email: "kantoor@transportkuipers.example",
		phone: "038-4651093",
		yearsAgo: 1.5,
		sites: [
			{
				name: "Zwolle",
				address: "Rieteweg 9",
				postalCode: "8041 AJ",
				city: "Zwolle",
				contactChannel: "phone",
				docks: 3,
				kit: "standard",
				installedMonthsAgo: 15,
			},
		],
	},
];

/** A customer the way the seed has them (like `generateCustomers`). */
export interface SalvoCustomer {
	id: number;
	code: string;
	name: string;
	contactName: string;
	email: string;
	phone: string;
	city: string;
	country: "Netherlands";
	segment: CustomerSegment;
	createdAt: Date;
}

/** A site the way the seed has them (like `generateSites`), with its docks. */
const makeSite = (id: number, customerId: number, createdAt: Date, fields: FixedSite) => ({
	id,
	customerId,
	name: fields.name,
	address: fields.address,
	postalCode: fields.postalCode,
	city: fields.city,
	country: "Netherlands",
	contactName: fields.contactName ?? null,
	contactPhone: fields.contactPhone ?? null,
	contactEmail: fields.contactEmail ?? null,
	contactChannel: fields.contactChannel ?? null,
	preferredDay: fields.preferredDay ?? null,
	slotStart: fields.slot?.[0] ?? null,
	slotEnd: fields.slot?.[1] ?? null,
	priority: fields.priority ?? ("normal" as SitePriority),
	accessNotes: fields.accessNotes ?? null,
	createdAt,
});
export type SalvoSite = ReturnType<typeof makeSite>;

/** A site's docks with Salvo: how many, their kit, and when it went in. */
export interface SiteDocks {
	siteId: number;
	docks: number;
	kit: DockKit;
	installedAt: Date;
}

/** Salvo Connect's customers (ids from 1, the pitch's distribution centre first) and their sites. */
export function generateSalvoCustomers() {
	const customers: SalvoCustomer[] = [];
	const sites: SalvoSite[] = [];
	const docks: SiteDocks[] = [];
	for (const fixed of fixedCustomers) {
		const id = customers.length + 1;
		const createdAt = addDays(now, -Math.round(fixed.yearsAgo * 365));
		customers.push({
			id,
			code: formatCode("customer", id),
			name: fixed.name,
			contactName: fixed.contactName,
			email: fixed.email,
			phone: fixed.phone,
			city: fixed.sites[0].city,
			country: "Netherlands",
			segment: fixed.segment,
			createdAt,
		});
		for (const fields of fixed.sites) {
			const site = makeSite(sites.length + 1, id, createdAt, fields);
			sites.push(site);
			docks.push({
				siteId: site.id,
				docks: fields.docks,
				kit: fields.kit,
				installedAt: addDays(now, -Math.round(fields.installedMonthsAgo * 30.4)),
			});
		}
	}
	return { customers, sites, docks };
}
