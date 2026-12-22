/**
 * The Salvo Connect demo tenant's core data: "Salvo Connect, powered by SOLOFY Connect", in which
 * SHLTR services Castell's Salvo dock safety systems in the Benelux. Each asset at a customer's
 * docks (control cabinet, Wheel-Lok, key-exchange interlock, dock traffic light) has its QR code,
 * which the customer's people scan for its information, manuals, history and inspections, and to
 * report a fault. Its customers are made-up distribution and logistics companies; the first,
 * Distributiecentrum Lelystad, is the pitch's example of one distribution centre with 20 Salvo
 * assets. Like SHLTR's (`../shltr/`), it's deterministic for a seeded `faker`, relative to when the
 * seed runs, and runs the tenant's modules' steps (`TenantSteps`) at the same points.
 */
import type { Faker } from "@faker-js/faker";

import { generateShltrSignoffs } from "../shltr/signoffs.ts";
import type { DemoProfile, SeedEquipment, TenantData, TenantSteps } from "../tenant.ts";
import { generateSalvoCustomers } from "./customers.ts";
import { generateSalvoEngineers } from "./engineers.ts";
import { generateSalvoEquipment } from "./equipment.ts";
import {
	generateSalvoOrders,
	salvoNotes as notesOf,
	updateSalvoEquipmentStatus,
} from "./orders.ts";

export { HERO_CUSTOMER } from "./customers.ts";

/**
 * Salvo Connect's core data, ids from 1, and where its assets are: its customers' sites, and each
 * asset's site and dock there.
 */
export function generateSalvoTenant(faker: Faker, steps: TenantSteps[] = []) {
	const profile: DemoProfile = "salvo";
	const modules: Record<string, unknown> = {};
	const { customers, sites, docks } = generateSalvoCustomers();
	const engineers = generateSalvoEngineers(faker);
	const units = generateSalvoEquipment(faker, customers, sites, docks);

	const equipments: SeedEquipment[] = units.map(
		({ siteId: _siteId, location: _location, ...unit }) => unit,
	);
	const draft = { faker, profile, customers, engineers, equipments, modules };
	for (const step of steps) step.afterEquipment?.(draft);
	const orders = generateSalvoOrders(faker, { customers, sites, units, engineers });
	for (const step of steps) step.afterOrders?.({ ...draft, orders });
	updateSalvoEquipmentStatus(equipments, orders);

	const data: TenantData = { profile, customers, engineers, equipments, orders, modules };
	const placed = {
		sites,
		units: new Map(
			units.map((unit) => [unit.id, { siteId: unit.siteId, location: unit.location }]),
		),
	};
	return { data, placed };
}

/** The notes on Salvo Connect's orders: the work order check's demo jobs' (`./orders.ts`). */
export const salvoNotes = (data: TenantData) => notesOf(data.orders);

/** The sign-offs of Salvo Connect's done orders, as SHLTR's (`../shltr/signoffs.ts`). */
export const salvoSignoffs = (data: TenantData) =>
	generateShltrSignoffs(data.orders, data.customers, data.engineers);
