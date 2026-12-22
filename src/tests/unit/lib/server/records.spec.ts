import { rmSync } from "node:fs";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import type { Tenant } from "#lib/server/auth/session.ts";
import { db } from "#lib/server/db/index.ts";
import { customer, equipmentCategory } from "#lib/server/db/schema.ts";
import {
	byKey,
	defineRemoval,
	deleteAndLog,
	lookupBy,
	nameTaken,
	nextPosition,
	orNotFound,
	reorder,
} from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

const locals: { user?: { id: string; name: string }; tenant?: Tenant } = {};

vi.mock("$app/server", () => ({ getRequestEvent: () => ({ locals }) }));

// A temporary database made by the app's migrations, with a table that refers to customers besides.
// Not an in-memory one: libsql gives a transaction a connection of its own, which wouldn't see it.
const folder = await vi.hoisted(async () => {
	const [fs, os, path] = await Promise.all([
		import("node:fs"),
		import("node:os"),
		import("node:path"),
	]);
	return fs.mkdtempSync(path.join(os.tmpdir(), "records-spec-"));
});
vi.mock("#lib/server/db/index.ts", async () => {
	const path = await import("node:path");
	const { createClient } = await import("@libsql/client");
	const { drizzle } = await import("drizzle-orm/libsql");
	const { migrate } = await import("drizzle-orm/libsql/migrator");
	const schema = await import("#lib/server/db/schema.ts");
	const client = createClient({ url: `file:${path.join(folder, "test.db")}` });
	await migrate(drizzle(client), { migrationsFolder: path.resolve("drizzle") });
	await client.executeMultiple(`
		create table used (id integer primary key, customer_id integer references customer(id));
		insert into organization (id, name, slug, created_at) values
			('north', 'North', 'north', 0), ('south', 'South', 'south', 0);
		insert into user (id, name, email, email_verified, created_at, updated_at) values
			('u1', 'Jo', 'jo@north.test', 1, 0, 0);
	`);
	return { db: drizzle(client, { schema }) };
});

afterAll(() => {
	db.$client.close();
	rmSync(folder, { recursive: true, force: true });
});

const tenantOf = (organizationId: string): Tenant => ({
	organizationId,
	name: organizationId,
	slug: organizationId,
	roles: ["member"],
	modules: [],
});

const customerIds = async () =>
	(await db.all<{ id: number }>(sql`select id from customer order by id`)).map((row) => row.id);

beforeEach(async () => {
	locals.user = { id: "u1", name: "Jo" };
	locals.tenant = tenantOf("north");
	await db.run(sql`delete from used`);
	await db.run(sql`delete from customer`);
	await db.run(sql`delete from activity`);
	await db.run(sql`delete from deletion`);
	await db.run(sql`delete from equipment_category`);
	// North's with a gap and a tie in their places, and South's.
	await db.run(sql`insert into equipment_category (id, organization_id, name, specialty, position)
		values (10, 'north', 'Pomp', 'plumbing', 1), (11, 'north', 'Lift', 'controls', 4),
		(12, 'north', 'Deur', 'mechanical', 4), (20, 'south', 'Ketel', 'plumbing', 7)`);
	for (const [id, organizationId, code] of [
		[1, "north", "CUST-0001"],
		[2, "north", "CUST-0002"],
		[3, "south", "CUST-0003"],
	]) {
		await db.run(sql`insert into customer
			(id, organization_id, code, name, contact_name, email, phone, city, country, segment) values
			(${id}, ${organizationId}, ${code}, 'Acme', 'Ann', 'ann@acme.test', '1', 'Utrecht', 'NL', 'enterprise')`);
	}
});

describe("deleteAndLog", () => {
	test("deletes the record and logs it, in the tenant", async () => {
		await deleteAndLog(customer, {
			subject: { type: "customer", id: 1, label: "CUST-0001" },
			referenced: "In use",
		});
		expect(await customerIds()).toEqual([2, 3]);
		expect(
			await db.all(
				sql`select organization_id, user_id, action, subject_type, subject_id, subject_label from activity`,
			),
		).toEqual([
			{
				organization_id: "north",
				user_id: "u1",
				action: "deleted",
				subject_type: "customer",
				subject_id: "1",
				subject_label: "CUST-0001",
			},
		]);
	});

	test("leaves another tenant's record alone", async () => {
		await deleteAndLog(customer, {
			subject: { type: "customer", id: 3, label: "CUST-0003" },
			referenced: "In use",
		});
		expect(await customerIds()).toEqual([1, 2, 3]);
	});

	test("refuses with the message, and logs nothing, while rows still refer to it", async () => {
		await db.run(sql`insert into used (customer_id) values (1)`);
		const attempt = deleteAndLog(customer, {
			subject: { type: "customer", id: 1, label: "CUST-0001" },
			referenced: "In use",
		});
		await expect(attempt).rejects.toThrow(Refused);
		await expect(attempt).rejects.toHaveProperty("problems", [{ message: "In use" }]);
		expect(await customerIds()).toEqual([1, 2, 3]);
		expect(await db.all(sql`select id from activity`)).toEqual([]);
	});
});

/** The refusal a promise rejected with: its messages, its status for an HTTP error. */
async function refusal(work: Promise<unknown>) {
	try {
		await work;
	} catch (error) {
		if (error instanceof Refused) return error.problems.map((problem) => problem.message);
		return (error as { status?: number }).status;
	}
	throw new Error("Not refused");
}

describe("defineRemoval", () => {
	const removeCustomer = defineRemoval({
		table: customer,
		find: (tx, id) =>
			tx
				.select({ id: customer.id, code: customer.code })
				.from(customer)
				.where(sql`${customer.id} = ${id} and ${customer.organizationId} = 'north'`)
				.then(([found]) => found),
		notFound: () => "No such customer",
		subject: (found) => ({ type: "customer", id: found.id, label: found.code }),
		blockers: async (found) => (found.code === "CUST-0002" ? "Has orders" : undefined),
		referenced: () => "Still referred to",
	});

	const kept = () =>
		db.all(sql`select subject_label as label, table_name as "table" from deletion_row r
			join deletion d on d.id = r.deletion_id`);

	test("deletes the record and logs it, and keeps its row for the undo it offers", async () => {
		expect(await removeCustomer(1)).toMatchObject({ changed: true, undo: { records: 1 } });
		expect(await customerIds()).toEqual([2, 3]);
		expect(await kept()).toEqual([{ label: "CUST-0001", table: "customer" }]);
		expect(await db.all(sql`select action, subject_id from activity`)).toEqual([
			{ action: "deleted", subject_id: "1" },
		]);
	});

	test("refuses what the blockers name, and a record rows refer to, logging nothing", async () => {
		expect(await refusal(removeCustomer(2))).toEqual(["Has orders"]);
		await db.run(sql`insert into used (customer_id) values (1)`);
		expect(await refusal(removeCustomer(1))).toEqual(["Still referred to"]);
		expect(await customerIds()).toEqual([1, 2, 3]);
		expect(await db.all(sql`select id from activity`)).toEqual([]);
		expect(await kept()).toEqual([]);
	});

	test("is a 404 for a record it doesn't find", async () => {
		expect(await refusal(removeCustomer(3))).toBe(404);
	});
});

describe("lookupBy", () => {
	const byCode = lookupBy(customer, customer.code, { id: customer.id }, (code) => `No ${code}`);

	test("finds the tenant's record by its key, with the fields asked for", async () => {
		expect(await byCode("CUST-0002")).toEqual({ id: 2 });
		expect(await byCode("CUST-0002", { code: customer.code })).toEqual({ code: "CUST-0002" });
		const joined = await byCode("CUST-0001", (where) =>
			db.select({ id: customer.id }).from(customer).where(where),
		);
		expect(joined).toEqual({ id: 1 });
	});

	test("is a 404 for another tenant's record, with its message", async () => {
		await expect(byCode("CUST-0003")).rejects.toMatchObject({
			status: 404,
			body: { message: "No CUST-0003" },
		});
	});
});

describe("ordered records", () => {
	const places = () =>
		db
			.select({ id: equipmentCategory.id, position: equipmentCategory.position })
			.from(equipmentCategory)
			.where(eq(equipmentCategory.organizationId, "north"))
			.orderBy(equipmentCategory.position, equipmentCategory.id);

	test("nextPosition is after the tenant's last, 0 for the first", async () => {
		expect(await nextPosition(db, equipmentCategory)).toBe(5);
		expect(await nextPosition(db, equipmentCategory, sql`0`)).toBe(0);
		locals.tenant = tenantOf("west");
		expect(await nextPosition(db, equipmentCategory)).toBe(0);
	});

	test("reorder moves one past its neighbour and numbers them afresh", async () => {
		const moved = await db.transaction((tx) => reorder(tx, equipmentCategory, 12, "up"));
		expect(moved).toEqual([
			{ id: 10, from: 1, to: 0 },
			{ id: 12, from: 4, to: 1 },
			{ id: 11, from: 4, to: 2 },
		]);
		expect(await places()).toEqual([
			{ id: 10, position: 0 },
			{ id: 12, position: 1 },
			{ id: 11, position: 2 },
		]);
	});

	test("reorder changes nothing at the ends, or for another tenant's", async () => {
		expect(await db.transaction((tx) => reorder(tx, equipmentCategory, 10, "up"))).toEqual([]);
		expect(await db.transaction((tx) => reorder(tx, equipmentCategory, 20, "down"))).toEqual([]);
		expect(await places()).toEqual([
			{ id: 10, position: 1 },
			{ id: 11, position: 4 },
			{ id: 12, position: 4 },
		]);
	});

	test("nameTaken finds the tenant's same name in any ASCII case, but the one renamed", async () => {
		expect(await nameTaken(db, equipmentCategory, "LIFT")).toMatchObject({ id: 11, name: "Lift" });
		expect(await nameTaken(db, equipmentCategory, "lift", { except: 11 })).toBeUndefined();
		expect(await nameTaken(db, equipmentCategory, "Ketel")).toBeUndefined();
	});
});

describe("orNotFound and byKey", () => {
	test("orNotFound answers the row, a select's first row, or a 404", () => {
		expect(orNotFound({ id: 1 }, "Gone")).toEqual({ id: 1 });
		expect(orNotFound([{ id: 1 }, { id: 2 }], "Gone")).toEqual({ id: 1 });
		expect(() => orNotFound([], "Gone")).toThrow(expect.objectContaining({ status: 404 }));
		expect(() => orNotFound(undefined, "Gone")).toThrow(
			expect.objectContaining({ body: expect.objectContaining({ message: "Gone" }) }),
		);
	});

	test("byKey finds a batch's row by its key, or a 404 that names the key as asked", () => {
		const find = byKey(
			[{ id: 7, name: "Jo" }],
			(row) => row.id,
			(id) => `No engineer ${id}`,
		);
		expect(find(7)).toEqual({ id: 7, name: "Jo" });
		expect(() => find(Number("007x"), "007x")).toThrow(
			expect.objectContaining({
				status: 404,
				body: expect.objectContaining({ message: "No engineer 007x" }),
			}),
		);
	});
});
