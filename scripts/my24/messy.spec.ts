import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { expect, test } from "vite-plus/test";

import { migrateFolder } from "./import.ts";
import type { Table } from "./source.ts";
import tables from "./tables.json" with { type: "json" };

const created = "2025-03-20 08:00:00+00";
const person = { date_joined: created, is_active: true };
const order = { created, order_type: "repair", start_date: "2025-04-01", end_date: "2025-04-01" };

/** What years of real use left behind, each in its smallest form. */
const messy: Partial<Record<Table, object[]>> = {
	customer_customer: [
		{ name: "First", customer_id: "0", address: "Kade 1", city: "Delft", created },
		{ name: "Second", customer_id: "0", address: "Kade 2", city: "Delft", created },
	],
	auth_user: [
		{ ...person, email: "shared@example.invalid", first_name: "One" },
		{ ...person, email: "shared@example.invalid", first_name: "Two" },
		{ ...person, email: "norole@example.invalid", first_name: "Three" },
		{ ...person, email: "portal@example.invalid", first_name: "Four" },
	],
	user_engineer: [{ user_id: 1 }, { user_id: 2 }],
	user_customeruser: [{ user_id: 4 }],
	equipment_location: [{ customer_id: 1, name: "Hall" }, { name: "" }],
	equipment_equipment: [
		{ customer_id: 2, location_id: 1, serialnumber: "S-1", name: "Door", created },
		{ customer_id: 1, location_id: 1, serialnumber: "s-1", name: "Gate", created },
		{ name: "Loose", created },
	],
	inventory_material: [
		{ identifier: "A", name: "Spray", unit: "spuitbus", price_selling: "2.00" },
		{ identifier: "A", name: "Cable", unit: "per meter", price_selling: "1.00" },
	],
	statuscode_statuscode: [{ statuscode: "Geannuleerd", code_type: "order" }],
	order_order: [
		// A shared code: the name says which customer.
		{ ...order, order_id: "1", customer_id: "0", order_name: "second" },
		// A deleted customer, twice.
		{ ...order, order_id: "2", customer_id: "gone", order_name: "Former", order_city: "Breda" },
		{ ...order, order_id: "3", customer_id: "gone", order_name: "former " },
		// A plan that ends when it starts, with seconds, and a country that isn't one.
		{
			...order,
			order_id: "4",
			customer_relation_id: 1,
			start_time: "09:28:55",
			end_time: "09:28:55",
			order_address: "Elders 1",
			order_country_code: "..",
		},
		{ ...order, order_id: "5", customer_relation_id: 1 },
		// Still to come.
		{ ...order, order_id: "6", customer_relation_id: 1, end_date: "2025-06-01" },
		{ ...order, order_id: "7", order_name: "" },
	],
	mobile_assignedorder: [
		{ order_id: 1, engineer_id: 2, started: "2025-04-01 10:00+00", ended: "2025-04-01 09:00+00" },
	],
	order_status: [
		{ order_id: 1, assignedorder_id: 1, status: "first text", created },
		{ order_id: 2, assignedorder_id: 1, status: "second text", created },
		{ order_id: 5, statuscode_id: 1, status: "", created },
	],
	order_orderline: [{ order_id: 4, equipment_id: 1 }],
	mobile_assignedordermaterial: [{ assigned_order_id: 1, material_id: 1, amount: "0.50" }],
	order_orderdocument: [
		{ order_id: 1, file: "lost.pdf", created },
		{ order_id: 1, file: "old.doc", created },
	],
	workforce_userworkhours: [
		{ user_id: 3, start_date: "2025-04-02", work_start: "10:00", work_end: "11:00" },
		{ username: "left", start_date: "2025-04-02", work_start: "10:00", work_end: "12:00" },
	],
	workforce_leavetype: [{ name: "Holiday", counts_as_leave: true }],
	workforce_userleavehours: [
		{
			// Sunday to Tuesday at 4:48 a day, the Sunday counted.
			user_id: 1,
			leave_type_id: 1,
			start_date: "2025-06-01",
			end_date: "2025-06-03",
			start_date_is_whole_day: true,
			start_date_hours: 4,
			start_date_minutes: 48,
			end_date_is_whole_day: true,
			end_date_hours: 4,
			end_date_minutes: 48,
			duration: "51840",
		},
	],
};

test("imports what real data looks like, keeps it all and says what it did", async () => {
	const root = mkdtempSync(join(import.meta.dirname, ".fixture-"));
	try {
		const database = join(root, "target.db");
		const client = createClient({ url: "file:" + database });
		try {
			await migrate(drizzle(client), { migrationsFolder: "drizzle" });
			await client.executeMultiple(`insert into organization(id,slug,name,created_at) values ('a','north','North',1);
 insert into user(id,email,name,created_at,updated_at) values ('u','owner@example.invalid','Owner',1,1);
 insert into member(id,user_id,organization_id,role,created_at) values ('m','u','a','owner',1);`);
		} finally {
			client.close();
		}
		mkdirSync(join(root, "files"));
		writeFileSync(join(root, "files", "old.doc"), "an old format");
		const counts: Record<string, number> = {};
		for (const table of Object.keys(tables) as Table[]) {
			const rows = messy[table] ?? [];
			counts[table] = rows.length;
			writeFileSync(
				join(root, table + ".ndjson"),
				rows.map((row, i) => JSON.stringify({ id: i + 1, ...row })).join("\n"),
			);
		}
		writeFileSync(
			join(root, "manifest.json"),
			JSON.stringify({
				version: 1,
				schema: "synthetic",
				member: "88",
				year: 2025,
				day: "2025-05-01",
				zone: "Europe/Amsterdam",
				counts,
				missing: ["lost.pdf"],
			}),
		);
		const run = () =>
			migrateFolder(
				{
					folder: root,
					organization: "north",
					database,
					media: join(root, "media"),
					dryRun: false,
					publishPhotos: false,
				},
				(report) => expect(report.errors).toEqual([]),
			);
		const report = run();
		expect(report.tables.order_orderdocument.reasons).toEqual({
			"missing file": 1,
			"unsupported file type": 1,
		});
		expect(report.tables.auth_user.failed).toBe(0);

		const db = new DatabaseSync(database, { readOnly: true });
		try {
			const all = (sql: string) => db.prepare(sql).all();
			expect(all("select code,name from customer order by code")).toEqual([
				{ code: "0", name: "First" },
				{ code: "0-2", name: "Second" },
				{ code: "MY24-NONE", name: "My24 (no customer)" },
				{ code: "MY24-O2", name: "Former" },
			]);
			expect(
				all(
					'select o.number,o.status,c.code,o.scheduled_until as until from "order" o join customer c on c.id=o.customer_id order by o.number',
				),
			).toEqual([
				{ number: "1", status: "completed", code: "0-2", until: null },
				{ number: "2", status: "completed", code: "MY24-O2", until: null },
				{ number: "3", status: "completed", code: "MY24-O2", until: null },
				{ number: "4", status: "completed", code: "0", until: null },
				{ number: "5", status: "cancelled", code: "0", until: null },
				{ number: "6", status: "quote", code: "0", until: null },
				{ number: "7", status: "completed", code: "MY24-NONE", until: null },
			]);
			expect(
				all(
					"select e.serial_number as serial,l.name,c.code from equipment e join customer c on c.id=e.customer_id left join equipment_location l on l.id=e.location_id order by e.id",
				),
			).toEqual([
				{ serial: "S-1", name: "Hall", code: "0-2" },
				{ serial: "MY24-2", name: "Hall", code: "0" },
				{ serial: "MY24-3", name: null, code: "MY24-NONE" },
			]);
			expect(all("select sku,unit from material order by id")).toEqual([
				{ sku: "A", unit: "pcs" },
				{ sku: "A-2", unit: "m" },
			]);
			expect(all("select quantity from order_line")).toEqual([{ quantity: 0.5 }]);
			// The unit is another customer's now, so its order keeps it as text.
			expect(all("select text from order_note")).toContainEqual({ text: "Door · S-1" });
			expect(all("select count(*) as n from order_unit")).toEqual([{ n: 0 }]);
			expect(
				all(
					"select s.name,p.note from order_progress p join progress_status s on s.id=p.status_id order by p.id",
				),
			).toEqual([
				{ name: "My24", note: "first text" },
				{ name: "My24", note: "second text" },
				{ name: "Geannuleerd", note: "Geannuleerd" },
			]);
			expect(all("select name,active from engineer order by id")).toEqual([
				{ name: "One", active: 1 },
				{ name: "Two", active: 1 },
				{ name: "Three", active: 0 },
				{ name: "left", active: 0 },
			]);
			expect(all("select role,email from invitation")).toEqual([
				{ role: "engineer", email: "shared@example.invalid" },
			]);
			expect(all("select start,minutes from workforce_absence order by start")).toEqual([
				{ start: "2025-06-02", minutes: 288 },
				{ start: "2025-06-03", minutes: 288 },
			]);
		} finally {
			db.close();
		}
		for (const { insert, update } of Object.values(run().target))
			expect({ insert, update }).toEqual({ insert: 0, update: 0 });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}, 60_000);
