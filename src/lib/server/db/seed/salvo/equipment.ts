/**
 * Salvo Connect's assets: per dock of a customer's site, the Salvo kit its site has (`DockKit`):
 * the dock's control cabinet (SCP), its Wheel-Lok, and at some sites a key-exchange interlock and a
 * dock traffic light. All by Castell, each with a serial of its own (`SCP-24-01873`), named after
 * its dock and placed there ("Dock 04"), so each has its QR code and portal page.
 */
import type { Faker } from "@faker-js/faker";

import type { EquipmentStatus } from "#lib/models.ts";

import type { SeedCategory } from "../categories.ts";
import { addDays } from "../clock.ts";
import type { DockKit, SalvoCustomer, SalvoSite, SiteDocks } from "./customers.ts";

export type SalvoCategory = Extract<
	SeedCategory,
	"salvo_cabinet" | "wheel_lok" | "key_interlock" | "dock_light"
>;

/** What each kind of asset is called, its serials' prefix and its models. */
const kinds: Record<SalvoCategory, { name: string; prefix: string; models: string[] }> = {
	salvo_cabinet: {
		name: "Salvo schakelkast",
		prefix: "SCP",
		models: ["Salvo SCP-100", "Salvo SCP-200"],
	},
	wheel_lok: { name: "Wheel-Lok", prefix: "WL", models: ["Wheel-Lok WL-2", "Wheel-Lok WL-3"] },
	key_interlock: {
		name: "Sleutelinterlock",
		prefix: "KX",
		models: ["Salvo KX-2 sleuteloverdracht", "Salvo KX-4 sleuteloverdracht"],
	},
	dock_light: { name: "Dockverkeerslicht", prefix: "DL", models: ["Salvo DL-RG LED"] },
};

/** The assets at a dock, by the site's kit. */
const kits: Record<DockKit, SalvoCategory[]> = {
	standard: ["salvo_cabinet", "wheel_lok"],
	full: ["salvo_cabinet", "wheel_lok", "key_interlock", "dock_light"],
	lights: ["wheel_lok", "dock_light"],
};

/** An asset as the seed has them (like `generateEquipment`), with its site, place and name. */
export interface SalvoUnit {
	id: number;
	serialNumber: string;
	model: string;
	manufacturer: string;
	category: SalvoCategory;
	status: EquipmentStatus;
	customerId: number;
	installedAt: Date;
	warrantyUntil: Date;
	name: string;
	siteId: number;
	location: string;
}

/** The assets at the customers' docks (ids from 1), dock by dock, site by site. */
export function generateSalvoEquipment(
	faker: Faker,
	customers: SalvoCustomer[],
	sites: SalvoSite[],
	docks: SiteDocks[],
) {
	const units: SalvoUnit[] = [];
	const serials = new Set<string>();
	const serialOf = (category: SalvoCategory, installedAt: Date) => {
		const year = String(installedAt.getFullYear()).slice(2);
		let serial: string;
		do {
			serial = `${kinds[category].prefix}-${year}-${faker.string.numeric({ length: 5, allowLeadingZeros: true })}`;
		} while (serials.has(serial));
		serials.add(serial);
		return serial;
	};
	for (const customer of customers) {
		for (const site of sites.filter((each) => each.customerId === customer.id)) {
			const { docks: count, kit, installedAt } = docks.find((each) => each.siteId === site.id)!;
			// One model per site and kind: a site gets one delivery.
			const models = Object.fromEntries(
				Object.entries(kinds).map(([key, kind]) => [key, faker.helpers.arrayElement(kind.models)]),
			) as Record<SalvoCategory, string>;
			for (let d = 1; d <= count; d++) {
				const dock = `Dock ${String(d).padStart(2, "0")}`;
				for (const category of kits[kit]) {
					const installed = addDays(installedAt, faker.number.int({ min: 0, max: 2 }));
					units.push({
						id: units.length + 1,
						serialNumber: serialOf(category, installed),
						model: models[category],
						manufacturer: "Castell",
						category,
						status: "operational",
						customerId: customer.id,
						installedAt: installed,
						warrantyUntil: addDays(installed, 2 * 365),
						name: `${kinds[category].name} ${dock}`,
						siteId: site.id,
						location: dock,
					});
				}
			}
		}
	}
	return units;
}
