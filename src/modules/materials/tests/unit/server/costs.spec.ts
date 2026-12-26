import { beforeAll, describe, expect, test, vi } from "vite-plus/test";

import type { OrderFacts } from "#lib/orders/extensions.ts";
import type { Tenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { materialCosts } from "#modules/materials/server/costs.ts";
import { at } from "#unit/temporal-support.ts";

const tenant: Tenant = {
	organizationId: "north",
	name: "North",
	slug: "north",
	roles: ["member"],
	modules: ["materials"],
};
const locals = { user: { id: "u1", name: "Jo" }, tenant };

vi.mock("$app/server", () => ({ getRequestEvent: () => ({ locals }) }));
// An in-memory database with just the tables the costs read, instead of the app's.
vi.mock("#lib/server/db/index.ts", async () => {
	const { createClient } = await import("@libsql/client");
	const { drizzle } = await import("drizzle-orm/libsql");
	const schema = await import("#lib/server/db/schema.ts");
	return { db: drizzle(createClient({ url: ":memory:" }), { schema }) };
});

describe("materialCosts", () => {
	beforeAll(async () => {
		await db.$client.executeMultiple(`
			create table material (
				id integer primary key, organization_id text, sku text, name text, unit text,
				unit_price integer, stock real
			);
			create table order_line (
				id integer primary key, organization_id text, order_id integer, material_id integer,
				quantity real, unit_price integer
			);
			create table loose_part (
				id integer primary key, organization_id text, order_id integer, name text,
				quantity real, unit text, unit_price integer
			);
			insert into material values
				(1, 'north', 'MAT-0001', 'Seal', 'pcs', 3, 10), (2, 'north', 'MAT-0002', 'Pipe', 'm', 1999, 10),
				(3, 'south', 'MAT-0001', 'Belt', 'pcs', 999, 10);
			insert into order_line (id, organization_id, order_id, material_id, quantity, unit_price) values
				(1, 'north', 1, 1, 2, 3), (2, 'north', 1, 2, 1.5, 1999), (3, 'north', 2, 1, 4, 100),
				(4, 'south', 3, 3, 1, 999);
			insert into loose_part values
				(1, 'north', 5, 'Bolt', 2, 'pcs', 150), (2, 'north', 5, 'Rope', 1.5, 'm', null),
				(3, 'south', 4, 'Bolt', 1, 'pcs', 999);
		`);
	});

	const orders = (...ids: number[]) =>
		ids.map((id): OrderFacts => ({
			id,
			type: "repair",
			status: "completed",
			equipmentIds: [],
			createdAt: at("2026-10-01 00:00"),
		}));

	test("adds the current tenant's lines up per order, and nothing for an order without", async () => {
		const costs = await materialCosts({ orders: orders(1, 2, 3, 4), items: false });
		expect([...costs]).toEqual([
			[1, { label: "Materials", amount: 6 + 2999 }],
			[2, { label: "Materials", amount: 400 }],
			// Another tenant's order's lines aren't this tenant's.
			[3, { label: "Materials", amount: 0 }],
			[4, { label: "Materials", amount: 0 }],
		]);
	});

	test("lists the lines when asked, linking to their materials", async () => {
		const costs = await materialCosts({ orders: orders(1, 4), items: true });
		expect(costs.get(1)?.items).toEqual([
			{
				key: "1",
				label: "Seal",
				detail: "MAT-0001",
				subject: { type: "material", id: "1", label: "MAT-0001" },
				quantity: "2 pcs",
				unitPrice: 3,
				amount: 6,
			},
			{
				key: "2",
				label: "Pipe",
				detail: "MAT-0002",
				subject: { type: "material", id: "2", label: "MAT-0002" },
				quantity: "1.5 m",
				unitPrice: 1999,
				amount: 2999,
			},
		]);
		expect(costs.get(4)).toMatchObject({ items: [], empty: "No materials on this order." });
	});

	test("adds the parts outside the catalogue, open while one has no price", async () => {
		const cost = (await materialCosts({ orders: orders(5), items: true })).get(5);
		expect(cost).toMatchObject({ amount: 300, open: "No price yet: Rope" });
		expect(cost?.items).toMatchObject([
			{ label: "Bolt", quantity: "2 pcs", unitPrice: 150, amount: 300 },
			{ label: "Rope", quantity: "1.5 m", unitPrice: null, amount: 0 },
		]);
	});
});
