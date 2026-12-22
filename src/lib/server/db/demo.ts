/**
 * The demo organizations and accounts the seed creates, see "Demo login" in README.md. Shared by
 * the seed and the end-to-end tests, which sign in with them. The demo is of Dutch field-service
 * companies, so the names are Dutch: two Fieldworks installers, SHLTR, the client whose
 * business the third shows (`docs/plans/shltr-domain.md`), and Salvo Connect, SHLTR's service of
 * Castell's Salvo dock safety systems ("powered by SOLOFY Connect", `seed/salvo/`).
 */
import type { DemoCustomerLink } from "./seed/portal.ts";

/** The password of every demo user. Local demo data only, documented in README.md. */
export const DEMO_PASSWORD = "fieldworks-demo";

/** The demo organizations (tenants). */
export const demoOrganizations = {
	north: { id: "org-north", name: "Fieldworks Noord" },
	south: { id: "org-south", name: "Fieldworks Zuid" },
	shltr: { id: "org-shltr", name: "SHLTR" },
	salvo: { id: "org-salvo", name: "Salvo Connect" },
	amex: { id: "org-amex", name: "AMEX Logistics" },
} as const;

/**
 * The head office of one of SHLTR's customers with several sites (Distributiecentrum Zutphen, made
 * up by the seed): its contact's account, who sees all of them (`seed/head-office.ts`).
 */
export const HEAD_OFFICE = {
	customer: "Distributiecentrum Zutphen",
	email: "hoofdkantoor@distributiecentrumzutphen.example",
} as const;

/** A demo account: its memberships, and what it's linked to there (an engineer, a customer). */
interface DemoUser {
	name: string;
	email: string;
	memberships: { organizationId: string; role: string }[];
	/** A field engineer: linked to the organization's first engineer, with work planned. */
	engineerIn?: string;
	/** A customer's contact: linked to that customer, with the breakdowns they reported. */
	customerIn?: DemoCustomerLink;
}

/**
 * Who's in which organization, with which role. SHLTR's people are in SHLTR only, so what the
 * Fieldworks tenants' tests expect of their members stays true.
 */
export const demoUsers: DemoUser[] = [
	{
		name: "Anouk de Vries",
		email: "admin@fieldworks.example",
		memberships: [
			{ organizationId: "org-north", role: "owner" },
			{ organizationId: "org-south", role: "owner" },
		],
	},
	{
		name: "Pieter Jansen",
		email: "planner@fieldworks.example",
		memberships: [{ organizationId: "org-north", role: "member" }],
	},
	{
		name: "Erik Visser",
		email: "engineer@fieldworks.example",
		memberships: [{ organizationId: "org-north", role: "engineer" }],
		/** A field engineer: linked to the organization's first engineer, with work today and soon. */
		engineerIn: "org-north",
	},
	{
		name: "Marloes Hendriks",
		email: "owner@shltr.example",
		memberships: [{ organizationId: "org-shltr", role: "owner" }],
	},
	{
		// The mockup's signed-in user, a planner ("Weggemans01" in its log).
		name: "Jan Weggemans",
		email: "jan@shltr.example",
		memberships: [{ organizationId: "org-shltr", role: "member" }],
	},
	{
		// The mockup's engineer ("lev"), SHLTR's first.
		name: "Lev Hoekstra",
		email: "lev@shltr.example",
		memberships: [{ organizationId: "org-shltr", role: "engineer" }],
		engineerIn: "org-shltr",
	},
	// Customers' contacts, in the customer portal at /portal (see `seed/portal.ts`).
	{
		// Riedel's facilities contact, for all of Riedel's sites.
		name: "Marieke Verhoeven",
		email: "facilitair@riedel.example",
		memberships: [{ organizationId: "org-shltr", role: "customer" }],
		customerIn: {
			organizationId: "org-shltr",
			customer: "Riedel B.V.",
			reports: [
				{
					description: "Sectionaaldeur expeditie gaat niet meer open, motor bromt wel.",
					priority: "urgent",
					hoursAgo: 3,
				},
				{
					description: "Snelroldeur maakt een schurend geluid bij het sluiten.",
					priority: "normal",
					hoursAgo: 26,
				},
				{
					description: "Dockleveller zakt langzaam weg als er een vrachtwagen staat.",
					priority: "high",
					hoursAgo: 75,
					decision: { accepted: true },
				},
				{
					description: "Deurdranger kantoordeur sluit te hard.",
					priority: "normal",
					hoursAgo: 120,
					decision: {
						rejectionReason:
							"Deze deur valt niet onder ons onderhoud; neem contact op met de installateur van het pand.",
					},
				},
			],
		},
	},
	{
		name: "Rob Weggemans",
		email: "rob@weggemans.example",
		memberships: [{ organizationId: "org-shltr", role: "customer" }],
		customerIn: {
			organizationId: "org-shltr",
			customer: "Weggemans Logistiek",
			reports: [
				{
					description: "Overheaddeur dock 2 blijft halverwege hangen.",
					priority: "high",
					hoursAgo: 5,
				},
			],
		},
	},
	{
		// A contact of North's first customer, without reports of their own yet.
		name: "Bram de Wit",
		email: "klant@fieldworks.example",
		memberships: [{ organizationId: "org-north", role: "customer" }],
		customerIn: { organizationId: "org-north" },
	},
	{
		// Pakhuis 7's contact, whose company's last bonus year waits for its choice in the portal.
		name: "Sanne Bakker",
		email: "inkoop@pakhuis7.example",
		memberships: [{ organizationId: "org-shltr", role: "customer" }],
		customerIn: { organizationId: "org-shltr", customer: "Pakhuis 7" },
	},
	{
		// Distributiecentrum Zutphen's head office, for all three of its sites: the sites overview's
		// story (a fault at one, an engineer on the way to another, the third fine) is
		// `seed/head-office.ts`'s, made last.
		name: "Ilse Brouwer",
		email: HEAD_OFFICE.email,
		memberships: [{ organizationId: "org-shltr", role: "customer" }],
		customerIn: { organizationId: "org-shltr", customer: HEAD_OFFICE.customer },
	},
	// Salvo Connect's people, in Salvo Connect only (last, so the others' places in this list stay).
	{
		name: "Bas van den Berg",
		email: "owner@salvo.example",
		memberships: [{ organizationId: "org-salvo", role: "owner" }],
	},
	{
		name: "Lotte Janssen",
		email: "planner@salvo.example",
		memberships: [{ organizationId: "org-salvo", role: "member" }],
	},
	{
		// SHLTR's Salvo service engineer, Salvo Connect's first.
		name: "Martijn Vos",
		email: "engineer@salvo.example",
		memberships: [{ organizationId: "org-salvo", role: "engineer" }],
		engineerIn: "org-salvo",
	},
	{
		// Distributiecentrum Lelystad's facilities contact, who scans its 20 Salvo assets' QR codes.
		name: "Esther Kramer",
		email: "facilitair@dclelystad.example",
		memberships: [{ organizationId: "org-salvo", role: "customer" }],
		customerIn: {
			organizationId: "org-salvo",
			customer: "Distributiecentrum Lelystad",
			reports: [
				{
					description: "Noodstop schakelkast dock 4 reageert niet; dock staat geblokkeerd.",
					priority: "urgent",
					hoursAgo: 1,
					unit: "Salvo schakelkast Dock 04",
				},
				{
					description: "Wheel-Lok dock 7 klemt bij het terugzetten.",
					priority: "normal",
					hoursAgo: 22,
					unit: "Wheel-Lok Dock 07",
				},
				{
					description:
						"Sleutel zit vast in de schakelkast van dock 6, de deur gaat niet meer dicht en we kunnen niet laden.",
					priority: "high",
					hoursAgo: 2,
					unit: "Salvo schakelkast Dock 06",
				},
				{
					description:
						"Wheel-Lok dock 7 klemt nog steeds, chauffeur kreeg hem er bijna niet uit. Graag snel kijken.",
					priority: "normal",
					hoursAgo: 3,
					unit: "Wheel-Lok Dock 07",
				},
				{
					description: "Display van de schakelkast dock 10 flikkert af en toe, verder werkt alles.",
					priority: "normal",
					hoursAgo: 5,
					unit: "Salvo schakelkast Dock 10",
				},
				{
					description:
						"Deurtje van de schakelkast dock 1 heeft een deuk en kras na een tik van een heftruck. Sluit nog wel.",
					priority: "normal",
					hoursAgo: 26,
					unit: "Salvo schakelkast Dock 01",
				},
				{
					description: "Schakelkast dock 9 geeft steeds de melding 'sensor' op het display.",
					priority: "high",
					hoursAgo: 76,
					unit: "Salvo schakelkast Dock 09",
					decision: { accepted: true },
				},
			],
		},
	},
	// AMEX Logistics's people (SOLOFY Connect's TMS/WMS demo), in AMEX only: its planner, the
	// handbook's signed-in user, and its first driver.
	{
		name: "Jaap Wisse",
		email: "planner@amex.example",
		memberships: [{ organizationId: "org-amex", role: "member" }],
	},
	{
		name: "Kees Vos",
		email: "driver@amex.example",
		memberships: [{ organizationId: "org-amex", role: "engineer" }],
		engineerIn: "org-amex",
	},
];
