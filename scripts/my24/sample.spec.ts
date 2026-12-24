import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { expect, test } from "vite-plus/test";

import { migrateFolder } from "./import.ts";
import { sample } from "./sample.ts";
import { readSource } from "./source.ts";
import tables from "./tables.json" with { type: "json" };

test("every table gets repeatable exporter rows, including both occurrences of a repeated hour", () => {
	const root = mkdtempSync(join(import.meta.dirname, ".fixture-"));
	try {
		const a = join(root, "a"),
			b = join(root, "b");
		const counts = sample(a, 100);
		sample(b, 100);
		expect(Object.keys(counts)).toEqual(Object.keys(tables));
		expect(Math.min(...Object.values(counts))).toBeGreaterThan(0);
		for (const file of ["manifest.json", ...Object.keys(tables).map((key) => key + ".ndjson")])
			expect(readFileSync(join(a, file), "utf8")).toEqual(readFileSync(join(b, file), "utf8"));
		const { data, manifest } = readSource(a);
		const [first, second] = data.order_order;
		expect(Date.parse(second.created) - Date.parse(first.created)).toBe(3600000);
		expect(data.order_orderline.some((row) => !row.equipment_id)).toBe(true);
		expect(data.mobile_assignedorderactivity.some((row) => row.work_correction === "-300")).toBe(
			true,
		);
		expect(() => sample(a, 100)).toThrow();
		// Version-one snapshots predate invoices. A partial pair is still corruption.
		for (const table of ["invoice_invoice", "invoice_invoiceline"] as const) {
			rmSync(join(a, table + ".ndjson"));
			Reflect.deleteProperty(manifest.counts, table);
			writeFileSync(join(a, "manifest.json"), JSON.stringify(manifest));
			if (table === "invoice_invoice") expect(() => readSource(a)).toThrow(/missing file/);
		}
		expect(readSource(a).data.invoice_invoice).toEqual([]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("reconciliation catches destination drift and ignores unrelated business on import and replay", async () => {
	const root = mkdtempSync(join(import.meta.dirname, ".fixture-"));
	try {
		const database = join(root, "target.db"),
			folder = join(root, "source"),
			media = join(root, "files");
		const client = createClient({ url: "file:" + database });
		try {
			await migrate(drizzle(client), { migrationsFolder: "drizzle" });
			await client.executeMultiple(`
 insert into organization(id,slug,name,created_at) values ('a','north','North',1),('b','south','South',1);
 insert into user(id,email,name,created_at,updated_at) values ('u','owner@example.invalid','Owner',1,1);
 insert into member(id,user_id,organization_id,role,created_at) values ('m','u','a','owner',1);
 insert into customer(organization_id,code,name,email,phone,contact_name,city,country,segment) values ('b','BR-1','Untouched','','','','','','small_business');
 create trigger corrupt_leave after insert on workforce_absence when new.type_id is not null begin update workforce_absence set minutes=1 where id=new.id; end;
 create trigger corrupt after insert on workforce_time begin update workforce_time set minutes=minutes+1 where id=new.id; end;
 `);
		} finally {
			client.close();
		}
		sample(folder, 100);
		const run = () =>
			migrateFolder(
				{ folder, organization: "north", database, media, dryRun: false, publishPhotos: false },
				(report) => {
					errors = report.errors;
				},
			);
		let errors: string[] = [];
		expect(run).toThrow(/validation failed/);
		expect(errors).toContain("time mismatch: otherMinutes");
		const db = new DatabaseSync(database);
		try {
			expect(db.prepare("select count(*) n from import_record").get()?.n).toBe(0);
			expect(errors.join(" ")).toContain("leaveMinutesByWorkerYearStatePaid mismatch");
			db.exec("drop trigger corrupt;drop trigger corrupt_leave");
		} finally {
			db.close();
		}
		const orders = join(folder, "order_order.ndjson");
		const before = readFileSync(orders, "utf8");
		const rows = before.trim().split("\n");
		rows[0] = JSON.stringify({
			...JSON.parse(rows[0]),
			branch_id: "2",
			customer_id: "LAB-00001",
			customer_relation_id: null,
		});
		writeFileSync(orders, rows.join("\n"));
		expect(run).toThrow(/validation failed/);
		expect(errors.join(" ")).toContain("conflicting customer code");
		writeFileSync(orders, before);
		const invoices = join(folder, "invoice_invoice.ndjson");
		const bills = readFileSync(invoices, "utf8").trim().split("\n");
		bills[0] = JSON.stringify({ ...JSON.parse(bills[0]), preliminary: "false" });
		writeFileSync(invoices, bills.join("\n"));
		const report = run();
		expect(report.tables.invoice_invoice.reasons).toEqual({ "unsupported invoice": 1 });
		expect(report.tables.invoice_invoiceline.skipped).toBe(1);
		expect(report.controls.invoiceExcludedCents).toMatchObject({ count: 1, gross: 9680 });
		expect(report.controls.invoiceCents).toMatchObject({
			target: { gross: (bills.length - 1) * 9680 },
			differences: [],
		});
		expect(report.controls.time).toMatchObject({
			source: { otherMinutes: 4500, orderMinutes: 5450 },
			differences: [],
		});
		expect(report.controls.ordersByMappedStatus).toMatchObject({
			target: { completed: 90 },
			differences: [],
		});
		expect(report.tables.order_order).toMatchObject({ read: 100, imported: 100, skipped: 0 });
		expect(report.tables.mobile_assignedordermaterial.reasons).toEqual({ "shared sale": 90 });
		const replay = run();
		expect(replay.controls).toEqual(report.controls);
		for (const table of Object.values(replay.tables)) expect(table.skipped).toBe(table.read);
		for (const table of Object.values(replay.target)) expect(table.insert + table.update).toBe(0);
		const check = new DatabaseSync(database, { readOnly: true });
		try {
			expect(check.prepare("select name from customer where organization_id='b'").get()?.name).toBe(
				"Untouched",
			);
			expect(
				check.prepare("select count(*) n from customer where organization_id='a'").get()?.n,
			).toBe(28);
		} finally {
			check.close();
		}
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
	// Two whole imports: a second alone, more beside the rest of the suite.
}, 30_000);
