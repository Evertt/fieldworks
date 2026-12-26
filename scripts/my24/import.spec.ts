import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { test, expect } from "vite-plus/test";

import { conditions } from "./conditions.ts";
import { instant, local, scaled, minutes, elapsed, type Table } from "./source.ts";
import tables from "./tables.json" with { type: "json" };
const created = "2025-03-30 04:00:00.900+00";
const date = "2025-03-30";
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvqeAAAAABJRU5ErkJggg==",
	"base64",
);

function fixture() {
	return {
		customer_customer: [
			{
				name: "Sample Works",
				customer_id: "ACC-12",
				external_identifier: "AB",
				standard_hours_hour: 1,
				standard_hours_minute: 20,
				address: "Sample 4",
				country_code: "nl",
				lat: "52.045",
				lon: "5.665",
				created,
			},
		],
		company_branch: [],
		auth_user: Array.from({ length: 6 }, (_, i) => ({
			email: "person" + i + "@example.invalid",
			first_name: "Person " + i,
			date_joined: created,
			is_active: true,
		})),
		user_engineer: [{ user_id: 1, contract_hours_week: "37.50" }],
		user_studentuser: [{ user_id: 2 }],
		user_planninguser: [{ user_id: 3 }],
		user_employeeuser: [{ user_id: 4 }],
		user_salesuser: [{ user_id: 5 }],
		user_customeruser: [{ user_id: 6, customer_id: 1 }],
		partner_partner: [{ partner_id: 9, peer_name: "Synthetic Partner" }],
		company_budget: [{ year: 2026, amount: "3123.45", amount_currency: "EUR" }],
		customer_maintenancecontract: [{ customer_id: 1 }],
		customer_maintenanceequipment: [
			{ contract_id: 1, tariff: "12.35", tariff_currency: "EUR", times_per_year: 3 },
		],
		equipment_equipmentstate: [
			{ equipment_id: 1, source: "", created, replace_months: 8 },
			{ equipment_id: 1, source: "", created: "2025-03-30 22:30:00+00", replace_months: 11 },
			{ equipment_id: 1, source: "checklist", created, replace_months: 0 },
		],
		equipment_building: [{ customer_id: 1, name: "Main" }],
		equipment_location: [
			{
				customer_id: 1,
				building_id: 1,
				name: "West",
				uuid: "0f8fad5b-d9cb-469f-a165-70867728950e",
			},
		],
		equipment_equipment: [
			{
				customer_id: 1,
				location_id: 1,
				serialnumber: "UNIT-11",
				name: "Door",
				brand: "Sample",
				type: "technical",
				price: "10.01",
				price_currency: "EUR",
				installation_date: date,
				uuid: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
			},
		],
		inventory_supplier: [
			{ identifier: "S1", name: "Wire Works", tel: "0100000000", city: "Delft" },
		],
		inventory_purchaseorder: [
			{
				supplier_id: 1,
				purchase_order_id: "PO-2025-00045",
				order_reference: "A9",
				created,
				expected_entry_date: date,
			},
			{ supplier_id: 1, purchase_order_id: "P2", created },
			{ supplier_id: 1, purchase_order_id: "P3", created },
		],
		inventory_purchaseorderstatus: [
			{ purchase_order_id: 1, status: "Ordered", created },
			{ purchase_order_id: 2, status: "Besteld", created },
			{ purchase_order_id: 2, status: "Geannuleerd", created },
		],
		inventory_purchaseordermaterial: [
			{ purchase_order_id: 1, material_id: 1, amount: 6 },
			{ purchase_order_id: 2, material_id: 1, amount: 9 },
			{ purchase_order_id: 3, material_id: 1, amount: 1 },
		],
		inventory_purchaseorderentry: [
			{ purchase_order_id: 1, purchase_order_material_id: 1, amount: 2, entry_date: date },
			{ purchase_order_material_id: 1, amount: 1 },
			{ purchase_order_id: 3, purchase_order_material_id: 3, amount: 1 },
		],
		inventory_material: [
			{
				supplier_relation_id: 1,
				price_purchase: "11.95",
				price_purchase_currency: "EUR",
				identifier: "WIRE",
				name: "Wire",
				unit: "m",
				price_selling: "19.95",
			},
		],
		inventory_stocklocation: [{ name: "Magazijn" }, { name: "Van", identifier: "V2" }],
		quotation_quotation: [
			{
				quotation_id: "Q-2025-00001",
				customer_relation_id: 1,
				quotation_expire_days: 14,
				created,
				total: "4.30",
				vat: "0.90",
				accepted: true,
			},
			{ quotation_id: "No-lines", customer_relation_id: 1 },
		],
		quotation_quotationline: [
			{
				quotation_id: 1,
				material_id: 1,
				amount: "2",
				material_name: "Wire",
				price: "2.15",
				vat_type: "21.0",
				vat: "0.90",
				total: "4.30",
			},
		],
		invoice_invoice: [],
		invoice_invoiceline: [],
		quotation_offer: [{ quotation_id: 1, is_sent: true }],
		inventory_stocklocationinventory: [
			{ material_id: 1, location_id: 1, amount: "3" },
			{ material_id: 1, location_id: 2, amount: "7" },
		],
		statuscode_statuscode: [{ statuscode: "Done", code_type: "order", end_order: true }],
		statuscode_statuscoderole: [{ statuscode_id: 1, settings_key: "order_accepted_status" }],
		statuscode_action: [
			{
				name: "Inform",
				type: "email",
				address: "alerts@example.invalid",
				statuscode_id: 1,
				template: "Ready",
				querymode: "and",
				json_conditions: JSON.stringify([
					{ field: "{{ order_type }}", operator: "=", value: "repair" },
					{ field: "{{ customer_id }}", operator: "=", value: "ACC-12" },
				]),
			},
		],
		order_order: [
			{
				order_id: "JOB-105",
				quotation_id: 1,
				customer_relation_id: 1,
				external_identifier: "source-1",
				order_type: "repair",
				description: "Service",
				order_contact: "Caretaker",
				planning_remarks: "Private",
				customer_remarks: "Welcome",
				customer_reference: "REF",
				purchase_number: "PO",
				start_date: date,
				start_time: "01:30:00",
				end_date: date,
				end_time: "03:30:00",
				created,
				org_member_id: 9,
				org_order_pk: 107,
			},
		],
		order_orderline: [
			{
				order_id: 1,
				equipment_id: 1,
				product: "Cable",
				material_relation_id: 1,
				location_relation_inventory_id: 2,
				amount: "2",
				price_selling: "2.15",
				mutation_simple_id: 77,
			},
			{ order_id: 1, product: "Free line", remarks: "Special" },
		],
		order_status: [
			{ order_id: 1, statuscode_id: null, status: "Old text", created },
			{ order_id: 1, statuscode_id: 1, status: "Done by worker", created },
		],
		mobile_trip: [
			{
				description: "Route",
				required_users: 2,
				start_name: "Depot",
				end_location_from_last_order: true,
				start_datetime_from_first_order: true,
				end_datetime_from_last_order: true,
			},
		],
		mobile_triporder: [{ trip_id: 1, order_id: 1 }],
		mobile_usertripavailability: [
			{ trip_id: 1, user_id: 2, is_accepted: true },
			{ trip_id: 1, user_id: 1, is_accepted: false },
		],
		mobile_assignedorder: [
			{ order_id: 1, engineer_id: 1, ended: created },
			{ order_id: 1, student_user_id: 1, ended: created },
		],
		mobile_assignedorderactivity: [
			{
				assigned_order_id: 1,
				user_id: 1,
				activity_date: date,
				work_start: "23:00:00",
				work_end: "01:00:00",
				travel_to: "00:15:00",
				work_correction: "-300.000000",
				extra_work: "1200",
				created,
			},
		],
		mobile_assignedordermaterial: [
			{ assigned_order_id: 1, material_id: 1, location_id: 2, amount: "1.25" },
			{ assigned_order_id: 1, material_id: 1, amount: "2.00", mutation_simple_id: 77 },
		],
		mobile_assignedorderworkorder: [
			{
				assigned_order_id: 1,
				signature_customer: "sign.png",
				signature_user: "sign.png",
				signature_name_customer: "Sample",
				signature_name_user: "Worker",
			},
		],
		mobile_assignedorderdocument: [{ assigned_order_id: 1, document: "sign.png", created }],
		order_orderdocument: [{ order_id: 1, file: "form.pdf", created }],
		equipment_locationdocument: [
			{ location_id: 1, name: "Drawing", description: "West wing", file: "form.pdf", created },
		],
		equipment_equipmentdocument: [{ equipment_id: 1, file: "form.pdf", created }],
		workforce_project: [{ name: "Bench" }],
		workforce_leavetype: [{ name: "Holiday", counts_as_leave: true }],
		workforce_userworkhours: [
			{
				user_id: 3,
				project_id: 1,
				start_date: date,
				work_start: "10:00",
				work_end: "11:00",
				work_correction: "-600",
			},
		],
		workforce_userleavehours: [
			{
				user_id: 1,
				start_date: "2025-12-31",
				end_date: "2026-01-01",
				leave_type_id: 1,
				duration: "34200",
				end_date_is_whole_day: false,
				end_date_hours: 2,
				is_accepted: true,
			},
			{
				user_id: 1,
				start_date: "2025-04-11",
				end_date: "2025-04-14",
				leave_type_id: 1,
				duration: "54000",
				is_accepted: true,
			},
			{
				user_id: 1,
				start_date: "2025-03-31",
				end_date: "2025-03-31",
				leave_type_id: 1,
				actual_duration: "7200",
				is_accepted: true,
			},
		],
		workforce_usersickleave: [{ user_id: 1, start_date: "2025-04-04", created_is_confirmed: true }],
	} satisfies Record<Table, object[]>;
}

test("decimals, minutes, overnight shifts and Amsterdam DST are exact", () => {
	expect(scaled("98765432.10", 100)).toBe(9876543210);
	expect(() => scaled("0.001", 100)).toThrow();
	expect(minutes("-360.000000")).toBe(-6);
	expect(() => minutes("60.001")).toThrow();
	expect(elapsed("23:45", "00:13")).toBe(28);
	expect(instant(created)).toBe(1743307200);
	expect(() => local(date, "02:30", "Europe/Amsterdam")).toThrow();
	expect(() => local("2025-10-26", "02:30", "Europe/Amsterdam")).toThrow();
});

test("rehearses, imports and reconciles a tenant on a migrated libSQL file", async () => {
	const root = mkdtempSync(join(import.meta.dirname, ".fixture-"));
	try {
		const file = join(root, "target.db"),
			media = join(root, "media");
		const client = createClient({ url: "file:" + file });
		try {
			await migrate(drizzle(client), { migrationsFolder: "drizzle" });
			await client.executeMultiple(`insert into organization(id,slug,name,created_at) values ('a','north','North',1),('b','south','South',1);
 insert into user(id,email,name,created_at,updated_at) values ('u','owner@example.invalid','Owner',1,1);
 insert into member(id,user_id,organization_id,role,created_at) values ('m','u','a','owner',1),('n','u','b','owner',1);
 insert into customer(organization_id,code,name,email,phone,contact_name,city,country,segment) values ('b','ACC-12','Untouched','','','','','','small_business');`);
		} finally {
			client.close();
		}
		const files = join(root, "files");
		mkdirSync(files);
		writeFileSync(join(files, "sign.png"), png);
		writeFileSync(join(files, "form.pdf"), "%PDF-1.6\n%%EOF");
		const data: Record<Table, object[]> = fixture();
		let publish = false;
		let verified = false;
		const run = (...args: string[]) => {
			const counts: Record<string, number> = {};
			for (const t of Object.keys(tables) as Table[]) {
				counts[t] = data[t].length;
				writeFileSync(
					join(root, t + ".ndjson"),
					data[t].map((r, i) => JSON.stringify({ id: i + 1, ...r })).join("\n"),
				);
			}
			writeFileSync(
				join(root, "manifest.json"),
				JSON.stringify({
					version: 1,
					schema: "synthetic",
					member: "88",
					year: 2025,
					signedAt:
						verified && data.mobile_assignedorderworkorder.length
							? { "1": "2025-03-30T03:59:00Z" }
							: {},
					zone: "Europe/Amsterdam",
					counts,
				}),
			);
			const result = spawnSync(
				process.execPath,
				[
					"scripts/my24/cli.ts",
					root,
					"--database",
					file,
					"--media",
					media,
					...(publish ? ["--publish-photos"] : []),
					"--organization",
					"north",
					...args,
				],
				{ encoding: "utf8" },
			);
			return { code: result.status, log: result.stdout + result.stderr };
		};
		const check = (...args: string[]) => {
			const result = run(...args);
			expect(result.code, result.log).toBe(0);
			return result.log;
		};
		const digest = () => createHash("sha256").update(readFileSync(file)).digest("hex");
		const before = digest();
		const doc = data.order_orderdocument[0];
		data.order_orderdocument[0] = { file: "../target.db", created, order_id: 1 };
		expect(run().log).toContain("unsafe media path");
		data.order_orderdocument[0] = doc;
		data.inventory_purchaseorder.push({ supplier_id: 1, purchase_order_id: "P4", created });
		for (let n = 0; n < 51; n++)
			data.inventory_purchaseordermaterial.push({
				purchase_order_id: 4,
				material_id: 1,
				amount: 1,
			});
		expect(run("--dry-run").log).toContain("inventory_purchaseorder#4 split draft");
		data.inventory_purchaseorder.pop();
		data.inventory_purchaseordermaterial.splice(3);
		Object.assign(data.workforce_userleavehours[0], { end_date_hours: null });
		expect(run("--dry-run").log).toContain("workforce_userleavehours#1 cannot allocate leave");
		Object.assign(data.workforce_userleavehours[0], { end_date_hours: 2 });
		const privateReport = check("--dry-run");
		expect(privateReport).toContain('/2026/approved/1": 120');
		expect(privateReport).toContain('/2025/approved/1": 1470');
		expect(privateReport).toContain("Warehouse = inventory_stocklocation #1");
		expect(privateReport).toContain("quotation 2 and its lines");
		expect(privateReport).toContain("signature images retained");
		expect(privateReport).toContain("image retained as a private document");
		verified = true;
		publish = true;
		expect(digest()).toEqual(before);
		expect(existsSync(media)).toBe(false);
		data.order_orderline.push({ order_id: 1, equipment_id: 55 });
		expect(run().log).toContain("unresolved unit");
		data.order_orderline.pop();
		Object.assign(data.inventory_purchaseorderentry[0], { purchase_order_id: 2 });
		expect(run().log).toContain("receipt without matching purchase order");
		Object.assign(data.inventory_purchaseorderentry[0], { purchase_order_id: 1 });
		expect(existsSync(media)).toBe(false);
		expect(digest()).toEqual(before);
		check();
		const imported = digest();
		check();
		expect(digest()).toEqual(imported);
		const inspect = (fn: (db: DatabaseSync) => void) => {
			const db = new DatabaseSync(file);
			try {
				fn(db);
			} finally {
				db.close();
			}
		};
		inspect((db) => {
			const get = (sql: string) => db.prepare(sql).get();
			expect(
				get("select amount from annual_budget where customer_id is null and year=2026")?.amount,
			).toBe(312345);
			expect(
				get("select maintenance from annual_budget where customer_id is not null and year=2026")
					?.maintenance,
			).toBe(3705);
			expect(get("select replace_on from equipment")?.replace_on).toBe("2026-02-28");
			expect(get("select latitude,longitude from customer_site where address='Sample 4'")).toEqual({
				latitude: 52.045,
				longitude: 5.665,
			});
			expect(
				get(
					"select name,building,title,d.description from equipment_location l join location_document d on d.location_id=l.id",
				),
			).toMatchObject({
				name: "Main / West",
				building: "Main",
				title: "Drawing",
				description: "West wing",
			});
			expect(
				readFileSync(
					join(media, String(get("select object_key from location_document")?.object_key)),
					"utf8",
				),
			).toContain("%PDF");
			expect(
				get(
					"select start_place,position,required,sum(accepted) as crew,count(*) as offers from trip join trip_stop on trip_stop.trip_id=trip.id join trip_offer on trip_offer.trip_id=trip.id",
				),
			).toEqual({ start_place: "Depot", position: 1, required: 2, crew: 1, offers: 2 });
			expect(
				get(
					"select name,unit_cost from supplier join material_supplier on supplier_id=supplier.id",
				),
			).toEqual({ name: "Wire Works", unit_cost: 1195 });
			expect(
				db
					.prepare(
						"select number,status,quantity,received,unit_cost from purchase_order join purchase_line on purchase_order_id=purchase_order.id order by purchase_order.id",
					)
					.all(),
			).toEqual([
				{ number: "PO-2025-00045", status: "ordered", quantity: 6, received: 3, unit_cost: 1195 },
				{ number: "P2", status: "cancelled", quantity: 9, received: 0, unit_cost: 1195 },
				{ number: "P3", status: "received", quantity: 1, received: 1, unit_cost: 1195 },
			]);
			expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
			for (const [table, count] of Object.entries({
				annual_budget: 2,
				order_site: 1,
				order_unit: 1,
				order_colleague: 1,
				order_line: 2,
				order_note: 2,
				order_document: 1,
				order_photo: 1,
				order_signoff: 1,
				order_time: 1,
				order_progress: 2,
				progress_status: 2,
				automation: 1,
				automation_run: 0,
				automation_customer: 1,
				activity: 0,
				invitation: 6,
				portal_contact: 1,
				equipment_document: 1,
				equipment_location: 2,
				location_document: 1,
				equipment_category: 1,
				workforce_option: 2,
				workforce_absence: 5,
				workforce_time: 1,
				partnership: 1,
				partner_share: 1,
				account: 0,
			}))
				expect(get(`select count(*) as n from "${table}"`)?.n, table).toBe(count);
			expect(get('select *,scheduled_until-scheduled_for as span from "order"')).toMatchObject({
				number: "JOB-105",
				status: "completed",
				completed_at: 1743307200,
				labor_hours: 2.25,
				span: 3600,
				purchase_number: "PO",
				customer_reference: "REF",
				contact_name: "Caretaker",
				planning_remarks: "Private",
				customer_remarks: "Welcome",
			});
			expect(get("select * from order_time")).toMatchObject({
				work_minutes: 120,
				travel_to_minutes: 15,
				correction_minutes: -5,
				extra_minutes: 20,
			});
			expect(get("select * from workforce_contract")?.weekly).toBe(2250);
			expect(get("select * from workforce_time")).toMatchObject({
				minutes: 50,
				correction_minutes: -10,
			});
			expect(
				db
					.prepare(
						'select start,"end",minutes from workforce_absence where type_id is not null order by start',
					)
					.all(),
			).toEqual([
				{ start: "2025-03-31", end: "2025-03-31", minutes: 120 },
				{ start: "2025-04-11", end: "2025-04-14", minutes: null },
				{ start: "2025-12-31", end: "2025-12-31", minutes: null },
				{ start: "2026-01-01", end: "2026-01-01", minutes: 120 },
			]);
			expect(get("select * from equipment")?.price).toBe(1001);
			expect(get("select * from quotation")).toMatchObject({
				state: "accepted",
				order_id: 1,
				expires: "2025-04-13",
			});
			expect(get("select name from stock_location")?.name).toBe("Van · V2");
			expect(get("select count(*) n from order_line_location")?.n).toBe(2);
			expect(
				get(
					"select sum(quantity) n from stock_movement join stock_movement_location on movement_id=id",
				)?.n,
			).toBe(7);
			expect(get("select * from material")).toMatchObject({ stock: 10, unit_price: 1995 });
			expect(get("select sum(quantity) as n from stock_movement")?.n).toBe(10);
			expect(get("select * from automation")).toMatchObject({
				enabled: 0,
				only_types: '["repair"]',
				limit_customers: 1,
			});
			expect(get("select * from order_signoff")?.signed_at).toBe(1743307140);
			expect(get("select * from order_signoff")?.signature).toBe(
				"data:image/png;base64," + png.toString("base64"),
			);
			expect(db.prepare("select note from order_progress order by id").all()).toEqual([
				{ note: "Old text" },
				{ note: "Done by worker" },
			]);
			expect(
				readFileSync(join(media, String(get("select * from order_photo")?.object_key))),
			).toEqual(png);
			expect(get("select * from customer where organization_id='b'")?.name).toBe("Untouched");
		});
		// Simulate a cutover started before some of the columns were there: of each table one row from
		// before them all, and of the units' and places' one from between them.
		inspect((db) => {
			for (const [table, columns, source] of [
				["equipment", ["old_qr_code"], "88/equipment/1"],
				["equipment_location", ["building", "old_qr_code"], "88/equipment_location/1"],
				["equipment_location", ["old_qr_code"], "88/equipment_location/building:1"],
				["customer_site", ["latitude", "longitude"], "88/customer_site/customer_customer:1"],
			] as const) {
				const current = db
					.prepare(
						"select * from " +
							table +
							" where id=(select json_extract(locator,'$.id') from import_record where source=?)",
					)
					.get(source)!;
				for (const column of columns) delete current[column];
				const previous = createHash("sha256").update(JSON.stringify(current)).digest("hex");
				db.prepare(
					"update " + table + " set " + columns.map((c) => c + "=null").join(",") + " where id=?",
				).run(current.id);
				db.prepare("update import_record set target_hash=?,source_hash='prior' where source=?").run(
					previous,
					source,
				);
			}
			expect(db.prepare("select replace_on from equipment").get()?.replace_on).not.toBeNull();
		});
		Object.assign(data.company_budget[0], { amount: "4100.99" });
		Object.assign(data.order_order[0], { description: "Revised" });
		Object.assign(data.inventory_purchaseorderentry[0], { amount: 5 });
		Object.assign(data.inventory_stocklocationinventory[0], { amount: "3.15" });
		Object.assign(data.order_status[1], { status: "Revised history" });
		check();
		inspect((db) => {
			expect(db.prepare('select description from "order"').get()?.description).toBe("Revised");
			expect(db.prepare("select stock from material").get()?.stock).toBe(10.15);
			expect(db.prepare("select replace_on from equipment").get()?.replace_on).toBe("2026-02-28");
			// What their labels hold, so those stay good.
			expect(db.prepare("select old_qr_code from equipment").get()?.old_qr_code).toBe(
				"7c9e6679-7425-40de-944b-e07fc1f90ae7",
			);
			expect(
				db.prepare("select old_qr_code from equipment_location where old_qr_code is not null").get()
					?.old_qr_code,
			).toBe("0f8fad5b-d9cb-469f-a165-70867728950e");
			expect(
				db.prepare("select building from equipment_location where building is not null").get()
					?.building,
			).toBe("Main");
			expect(
				db.prepare("select amount from annual_budget where customer_id is null").get()?.amount,
			).toBe(410099);
			expect(
				db
					.prepare(
						"select received,status from purchase_line join purchase_order on purchase_order_id=purchase_order.id where number='PO-2025-00045'",
					)
					.get(),
			).toEqual({ received: 6, status: "received" });
			expect(db.prepare("select sum(quantity) as n from stock_movement").get()?.n).toBeCloseTo(
				10.15,
			);
			expect(db.prepare("select note from order_progress order by id desc").get()?.note).toBe(
				"Revised history",
			);
			db.exec(`update "order" set description='Protected'`);
		});
		Object.assign(data.order_order[0], { description: "Clobber" });
		expect(run().log).toContain("local edit");
		inspect((db) =>
			expect(db.prepare('select description from "order"').get()?.description).toBe("Protected"),
		);

		for (const table of Object.keys(tables) as Table[]) data[table] = [];
		data.company_branch = [{ name: "Branch", country_code: "nl", created }];
		data.auth_user = [{ date_joined: created, email: "branch@example.invalid", is_active: true }];
		data.user_employeeuser = [{ user_id: 1, branch_id: 1 }];
		data.workforce_project = Array.from({ length: 135 }, (_, i) => ({ name: "Project " + i }));
		check("--organization", "south");
		inspect((db) => expect(db.prepare("pragma foreign_key_check").all()).toEqual([]));
		inspect((db) =>
			expect(
				db
					.prepare(
						"select customer.code from customer join portal_contact on customer.id=portal_contact.customer_id where customer.organization_id='b'",
					)
					.get()?.code,
			).toBe("BR-1"),
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}, 60000);

test("action filters preserve alternatives and never partially accept a mixed OR", () => {
	const filters = (querymode: string, field: string) =>
		conditions(
			{
				querymode,
				json_conditions: JSON.stringify([
					{ field: "{{order_type}}", operator: "=", value: "survey" },
					{ field, operator: "=", value: field === "order_type" ? "repair" : "urgent" },
				]),
			},
			new Map(),
		);
	expect(filters("or", "{{priority}}")).toBeNull();
	const choices = conditions(
		{
			querymode: "or",
			json_conditions: JSON.stringify(
				["repair", "survey"].map((value) => ({ field: "{{ order_type }}", operator: "=", value })),
			),
		},
		new Map(),
	);
	expect(choices?.types).toEqual(new Set(["repair", "survey"]));
	expect(filters("and", "{{priority}}")?.priorities).toEqual(new Set(["urgent"]));
});
