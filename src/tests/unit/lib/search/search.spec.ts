/**
 * The office's search (`findRecords`): the core's kinds of records and those of the modules that
 * are on, each only the tenant's own, the closest match first, by what its page is found by.
 */
import { describe, expect, test } from "vite-plus/test";

import { defineList, oneOf, searchedUrl } from "#lib/components/data-table/list-definition.ts";
import { ordersList } from "#lib/orders/list/orders-list.ts";
import { findRecords } from "#routes/office/search.remote.ts";
import type { Actor } from "#unit/lib/server/harness/actors.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	shltr,
	south,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const northId = organizationId("north");
const southId = organizationId("south");

const searched = (user: Actor, text: string) => as(user, () => data(findRecords, text));
const hitsOf = async (user: Actor, id: string, text: string) =>
	(await searched(user, text)).find((group) => group.section === id)?.hits ?? [];

describe("in North", () => {
	test("finds an order by the last digits of its number, first of all", async () => {
		const [{ number }] = await rows<{ number: string }>(
			`select number from "order" where organization_id = ? order by id limit 1`,
			[northId],
		);
		const [first] = await hitsOf(north.owner, "orders", number.slice(-4));
		expect(first).toMatchObject({ label: number, key: number });
	});

	test("finds customers, units and engineers", async () => {
		const [customer] = await rows<{ name: string; code: string }>(
			`select name, code from customer where organization_id = ? order by id limit 1`,
			[northId],
		);
		const [unit] = await rows<{ serial: string }>(
			`select serial_number as serial from equipment where organization_id = ? order by id limit 1`,
			[northId],
		);
		const [engineer] = await rows<{ id: number; name: string }>(
			`select id, name from engineer where organization_id = ? order by id limit 1`,
			[northId],
		);
		const first = async (id: string, text: string) => (await hitsOf(north.owner, id, text))[0];
		expect(await first("customers", customer.name)).toMatchObject({
			label: customer.name,
			key: customer.code,
		});
		expect((await first("equipment", unit.serial)).key).toBe(unit.serial);
		expect(await first("engineers", engineer.name)).toMatchObject({
			label: engineer.name,
			key: String(engineer.id),
		});
	});

	test("puts the customer with that name before their orders", async () => {
		const [{ name }] = await rows<{ name: string }>(
			`select c.name from customer c join "order" o on o.customer_id = c.id
			 where c.organization_id = ? order by c.id limit 1`,
			[northId],
		);
		const sections = (await searched(north.owner, name)).map((group) => group.section);
		expect(sections[0]).toBe("customers");
		expect(sections).toContain("orders");
	});

	test("shows a few of each kind, and says there are more", async () => {
		const orders = (await searched(north.owner, "ORD-")).find(
			(group) => group.section === "orders",
		)!;
		expect(orders.hits).toHaveLength(5);
		expect(orders.all).toBe("?q=ORD-");
	});

	test("finds the modules' records", async () => {
		for (const [module, table, column] of [
			["contracts", "contract", "number"],
			["invoices", "invoice", "number"],
			["materials", "material", "sku"],
			["quotations", "quotation", "number"],
			["purchasing", "purchase_order", "number"],
		]) {
			const [{ key }] = await rows<{ key: string }>(
				`select ${column} as key from ${table} where organization_id = ? order by id desc limit 1`,
				[northId],
			);
			const [first] = await hitsOf(north.owner, module, key);
			expect(first?.key, module).toBe(key);
		}
	});

	test("finds records by what their list does: an asset number, an email, what's to be done", async () => {
		const first = async (sqlText: string) =>
			(await rows<{ text: string }>(sqlText, [northId]))[0].text;
		const asset = "ASSET-4711-B";
		await rows(
			`update equipment set asset_number = ? where id =
			 (select min(id) from equipment where organization_id = ?) returning id`,
			[asset, northId],
		);
		const email = await first(
			`select email as text from engineer where organization_id = ? limit 1`,
		);
		const work = await first(
			`select description as text from "order" where organization_id = ? order by id desc limit 1`,
		);
		expect(await hitsOf(north.owner, "equipment", asset)).toHaveLength(1);
		expect(await hitsOf(north.owner, "engineers", email)).toHaveLength(1);
		expect(await hitsOf(north.owner, "orders", work.slice(0, 200))).not.toEqual([]);
	});

	test("finds a word longer than a Durable Object's `like` takes", async () => {
		const [{ id }] = await rows<{ id: number }>(
			`select id from "order" where organization_id = ? order by id limit 1`,
			[northId],
		);
		const long = `reference-${"x".repeat(60)}`;
		await rows(`update "order" set customer_reference = ? where id = ? returning id`, [long, id]);
		expect(await hitsOf(north.owner, "orders", long)).toHaveLength(1);
	});

	test("leaves out a module's records while it's off", async () => {
		const [{ number }] = await rows<{ number: string }>(
			`select number from contract where organization_id = ? order by id limit 1`,
			[northId],
		);
		const found = () => hitsOf(north.owner, "contracts", number);
		expect(await found()).toHaveLength(1);
		expect(await withoutModule("north", "contracts", found)).toEqual([]);
		expect(await found()).toHaveLength(1);
	});

	test("finds nothing for an empty search or for what isn't there", async () => {
		expect(await searched(north.owner, "  ")).toEqual([]);
		expect(await searched(north.owner, "no-such-thing-anywhere")).toEqual([]);
	});
});

test("links to a list without the filters it starts with", () => {
	const open = defineList({
		columns: { status: { filter: oneOf(["open", "done"]) } },
		defaults: { filters: { status: ["open"] } },
	});
	expect(searchedUrl(open, "Hörmann & co")).toBe("?q=H%C3%B6rmann+%26+co&status=");
	expect(searchedUrl(ordersList, "ORD-")).toBe("?q=ORD-");
});

describe("in South", () => {
	test("never finds North's records", async () => {
		const [customer] = await rows<{ name: string }>(
			`select name from customer c where organization_id = ? and not exists
			 (select 1 from customer o where o.organization_id = ? and o.name = c.name) order by id limit 1`,
			[northId, southId],
		);
		const [unit] = await rows<{ serial: string }>(
			`select serial_number as serial from equipment e where organization_id = ? and not exists
			 (select 1 from equipment o where o.organization_id = ? and o.serial_number = e.serial_number)
			 order by id limit 1`,
			[northId, southId],
		);
		expect(await searched(south.owner, customer.name)).toEqual([]);
		expect(await searched(south.owner, unit.serial)).toEqual([]);
	});
});

test("is the office's: not a field engineer's, nor a customer's", async () => {
	for (const user of [shltr.engineer, shltr.customer]) {
		expect(await as(user, () => call(findRecords, "a"))).toMatchObject({ status: 403 });
	}
});
