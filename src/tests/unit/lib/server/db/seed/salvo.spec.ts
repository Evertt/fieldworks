import { en, Faker, nl } from "@faker-js/faker";
import { describe, expect, test } from "vite-plus/test";

import { salvoCategories, specialtyOf } from "#lib/server/db/seed/categories.ts";
import { now } from "#lib/server/db/seed/clock.ts";
import { generateSalvoTenant, HERO_CUSTOMER } from "#lib/server/db/seed/salvo/index.ts";

/** Salvo Connect's demo data, as the seed makes it (with its seed). */
function generate() {
	const faker = new Faker({ locale: [nl, en] });
	faker.seed(20261210);
	return generateSalvoTenant(faker);
}

const { data, placed } = generate();
const { customers, equipments, engineers, orders } = data;
const hero = customers.find((c) => c.name === HERO_CUSTOMER)!;

describe("Salvo Connect's demo data", () => {
	test("is the same every time", () => {
		const again = generate();
		expect(again.data.orders).toEqual(orders);
		expect(again.data.equipments).toEqual(equipments);
	});

	test("has the pitch's distribution centre, with 20 Salvo assets at one site", () => {
		const own = equipments.filter((e) => e.customerId === hero.id);
		expect(own).toHaveLength(20);
		expect(new Set(own.map((e) => placed.units.get(e.id)!.siteId)).size).toBe(1);
		expect(own.map((e) => e.name)).toContain("Salvo schakelkast Dock 04");
	});

	test("has Castell assets in its own categories, with unique serials", () => {
		const keys = salvoCategories.map((category) => category.key as string);
		for (const unit of equipments) {
			expect(keys).toContain(unit.category);
			expect(unit.manufacturer).toBe("Castell");
		}
		const serials = equipments.map((e) => e.serialNumber);
		expect(new Set(serials).size).toBe(serials.length);
		// The other customers have 5 to 30 assets each.
		for (const customer of customers.filter((c) => c !== hero)) {
			const count = equipments.filter((e) => e.customerId === customer.id).length;
			expect(count).toBeGreaterThanOrEqual(5);
			expect(count).toBeLessThanOrEqual(30);
		}
	});

	test("orders are about their customer's assets, by engineers of their specialty", () => {
		const unitOf = new Map(equipments.map((e) => [e.id, e]));
		for (const order of orders) {
			for (const id of order.equipmentIds)
				expect(unitOf.get(id)!.customerId).toBe(order.customerId);
			const [first] = order.equipmentIds;
			if (order.engineerId === null || first === undefined) continue;
			const engineer = engineers.find((e) => e.id === order.engineerId)!;
			expect(engineer.specialty).toBe(specialtyOf(unitOf.get(first)!.category));
		}
	});

	test("has a year of work and the distribution centre's keuring planned", () => {
		expect(orders.filter((o) => o.status === "completed").length).toBeGreaterThan(50);
		expect(orders.some((o) => o.type === "breakdown" && o.status === "quote")).toBe(true);
		const keuring = orders.find(
			(o) => o.customerId === hero.id && o.type === "inspection" && o.status === "scheduled",
		);
		expect(keuring?.equipmentIds).toHaveLength(20);
		expect(keuring!.scheduledFor!.getTime()).toBeGreaterThan(now.getTime());
	});
});
