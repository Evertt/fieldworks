import { and, eq, sql, getTableName } from "drizzle-orm";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { expect, test, beforeAll } from "vite-plus/test";

import { unitDocuments } from "#lib/equipment/server/documents.ts";
import { createOrder } from "#lib/orders/order.remote.ts";
import { sweepOrderPhotos } from "#lib/orders/server/photos.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { day, moment } from "#lib/server/db/columns.ts";
import { db } from "#lib/server/db/index.ts";
import * as core from "#lib/server/db/schema.ts";
import { bucketStore } from "#lib/server/files/store.ts";
import { defineOperation } from "#lib/server/undo/operation.ts";
import { captureRows, restoreRows, deleteOldDeletions, heldKeys } from "#lib/server/undo/rows.ts";
import { runOperation } from "#lib/server/undo/run.ts";
import { undoToken } from "#lib/server/undo/undo.ts";
import { readRows, insertRow } from "#lib/server/undo/values.ts";
import { memoryBucket } from "#unit/lib/server/files/memory-bucket.ts";
import {
	as,
	north,
	rows,
	organizationId,
	value,
	south,
	submit,
} from "#unit/lib/server/harness/index.ts";

import { checkClosure, tenantDump } from "./round-trip.test-support.ts";

const sample = sqliteTable("sample", {
	id: integer("id").primaryKey(),
	at: moment("at"),
	day: day("day"),
	flag: integer("flag", { mode: "boolean" }),
	amount: real("amount"),
	payload: text("payload", { mode: "json" }),
	signature: text("signature"),
	empty: text("empty"),
	missing: text("missing"),
});

test("SQLite values survive JSON storage and reinsertion", () =>
	as(north.owner, () =>
		db.transaction(async (tx) => {
			await tx.run(
				sql`create table sample(id integer primary key, at integer, day text, flag integer, amount real, payload text, signature text, empty text, missing text)`,
			);
			await tx.run(
				sql`insert into sample values(1,1798000123,'2026-12-22',1,1.23456789012345,'{ "a": [true, null] }','data:image/png;base64,abcd+/==','',null)`,
			);
			const read = () => tx.all(sql`select * from sample`);
			const before = await read();
			const [values] = await readRows(tx, sample, sql`id=1`);
			await tx.run(sql`delete from sample`);
			await insertRow(tx, sample, JSON.parse(JSON.stringify(values)));
			expect(await read()).toEqual(before);
			await tx.run(sql`drop table sample`);
		}),
	));
const { equipment, order } = core;
const org = organizationId("north");
const key = org + "/conditions/shared.png";
const doc = org + "/equipment/unit.pdf";
const photo = org + "/orders/photo.png";
let customer: number, unit: number, other: number, work: number, dock: number;

const addUnit = (serial: string) =>
	value<number>(
		`insert into equipment(organization_id,serial_number,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until)
 select organization_id,?,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until from equipment where customer_id=? and organization_id=? limit 1 returning id`,
		[serial, customer, org],
	);
const addOrder = (number: string) =>
	value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description) values(?,?,?,'repair','quote','normal','Test') returning id`,
		[org, number, customer],
	);

beforeAll(async () => {
	const contract = await value<number>(
		`select id from contract where organization_id=? and customer_id in (select customer_id from equipment) limit 1`,
		[org],
	);
	customer = await value<number>("select customer_id from contract where id=?", [contract]);
	unit = await addUnit("kept");
	other = await addUnit("other");
	work = await addOrder("ORD-2026-80000");
	const site = await value<number>("select site_id from equipment where id=?", [unit]);
	await rows("insert into contract_equipment(customer_id,contract_id,equipment_id) values(?,?,?)", [
		customer,
		contract,
		unit,
	]);
	await rows(
		"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,0)",
		[org, work, customer, other],
	);
	const checklist = await value<number>(
		"insert into checklist(organization_id,order_id,equipment_id,template_id,name,validity_months,kind) values(?,?,?,1,'Test',12,'inspection') returning id",
		[org, work, other],
	);
	const point = await value<number>(
		"insert into checklist_result(organization_id,checklist_id,text,position) values(?,?,'Test',0) returning id",
		[org, checklist],
	);
	await rows(
		"insert into order_purchase(organization_id,order_id,supplier,reference,amount) values(?,?,'Parts','P-1',199)",
		[org, work],
	);
	await rows(
		"insert into order_message(organization_id,order_id,author,field,text) values(?,?,'Team',0,'Test')",
		[org, work],
	);
	await rows("insert into order_note(organization_id,order_id,text) values(?,?,'Test')", [
		org,
		work,
	]);
	await rows(
		"insert into order_signoff(organization_id,order_id,signer_name,signature,signed_at) values(?,?,'A','data:image/png;base64,abc',12345)",
		[org, work],
	);
	const line = await value<number>(
		"insert into order_line(organization_id,order_id,material_id,quantity,unit_price) select ?,?,id,1,100 from material where organization_id=? limit 1 returning id",
		[org, work, org],
	);
	await rows(
		"insert into loose_part(organization_id,order_id,name,quantity,unit) values(?,?,'Bolt',1,'pcs')",
		[org, work],
	);
	const van = await value<number>(
		"insert into stock_location(organization_id,name) values(?,'Test') returning id",
		[org],
	);
	await rows("insert into order_line_location(organization_id,line_id,location_id) values(?,?,?)", [
		org,
		line,
		van,
	]);
	const proof = await value<number>(
		"insert into order_photo(organization_id,order_id,position,object_key,content_type,size,scope) values(?,?,0,?,'image/png',1,'internal') returning id",
		[org, work, photo],
	);
	await rows(
		"insert into order_photo_unit(organization_id,photo_id,order_id,equipment_id,site_id) values(?,?,?,?,?)",
		[org, proof, work, other, site],
	);
	await rows("insert into checklist_photo(organization_id,photo_id,point_id) values(?,?,?)", [
		org,
		proof,
		point,
	]);
	await rows(
		"insert into order_document(organization_id,order_id,title,object_key,content_type,size,filename) values(?,?,'Test',?,'application/pdf',1,'order.pdf')",
		[org, work, org + "/orders/order.pdf"],
	);
	await rows(
		"insert into order_site(organization_id,order_id,customer_id,site_id) values(?,?,?,?)",
		[org, work, customer, site],
	);
	const engineer = await value<number>("select id from engineer where organization_id=? limit 1", [
		org,
	]);
	await rows("insert into order_colleague(organization_id,order_id,engineer_id) values(?,?,?)", [
		org,
		work,
		engineer,
	]);
	await rows(
		"insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) values(?,?,?,0,1)",
		[org, work, engineer],
	);
	await rows(
		"insert into schedule_stop(organization_id,order_id,engineer_id,day,position) values(?,?,?,'2026-01-01',1)",
		[org, work, engineer],
	);
	const tripId = await value<number>(
		"insert into trip(organization_id,description,required,stop_count) values(?,'Undo',1,1) returning id",
		[org],
	);
	await rows("insert into trip_stop(organization_id,trip_id,order_id,position) values(?,?,?,1)", [
		org,
		tripId,
		work,
	]);
	await rows(
		"insert into order_work(organization_id,order_id,text) values(?,?,'Adjusted the valve')",
		[org, work],
	);
	const entry = await value<number>(
		"insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_minutes,travel_back_minutes) values(?,?,?,'A','2026-01-01',60,15) returning id",
		[org, work, engineer],
	);
	await rows("insert into order_time_return(organization_id,entry_id) values(?,?)", [org, entry]);
	await rows(
		"insert into workforce_journey(organization_id,engineer_id,day,entry_id,entry_organization_id,leg,minutes,source) values(?,?,'2026-01-01',?,?,'back',22,'manual')",
		[org, engineer, entry, org],
	);
	const status = await value<number>(
		"insert into progress_status(organization_id,name,tone,position,active,engineers,customers) values(?,'Test','info',99,1,1,1) returning id",
		[org],
	);
	await rows(
		"insert into order_progress(organization_id,order_id,status_id,user_name) values(?,?,?,'A')",
		[org, work, status],
	);
	const automation = await value<number>(
		"insert into automation(organization_id,name,enabled,trigger,to_customer,to_reporter,to_engineers,alert,set_status_id) values(?,'Test',1,'order',0,0,0,0,?) returning id",
		[org, status],
	);
	await rows(
		"insert into automation_run(organization_id,automation_id,order_id,key,state) values(?,?,?,'T','done')",
		[org, automation, work],
	);
	await rows(
		"insert into quotation(organization_id,number,version,customer_id,recipient,title,expires,state,lines,discount,selected,order_id,order_organization_id) values(?,'Test',1,?,'A','Test','2027-01-01','accepted','[]',0,'[]',?,?)",
		[org, customer, work, org],
	);
	await rows("insert into order_request(organization_id,order_id,reporter_name) values(?,?,'A')", [
		org,
		work,
	]);
	await rows("insert into partner_order_classification(organization_id,order_id) values(?,?)", [
		org,
		work,
	]);
	await rows(
		"insert into maintenance_plan(organization_id,equipment_id,order_type,description,interval_months,next_due_on,anchor_day,last_order_id,last_order_organization_id) values(?,?,'repair','Test',6,'2027-01-01',1,?,?)",
		[org, unit, work, org],
	);
	dock = await value<number>(
		"insert into dock_position(organization_id,site_id,code,door_id,door_organization_id,leveller_id,leveller_organization_id) values(?,?,'Test',?,?,?,?) returning id",
		[org, site, unit, org, unit, org],
	);
	await rows(
		"insert into dock_escalation(organization_id,dock_id,equipment_id,order_id) values(?,?,?,?)",
		[org, dock, other, work],
	);
	const energy = await value<number>(
		"insert into energy_site(organization_id,site_id,name,meter_name,contracted_peak_kw,contracted_kwh_per_year) values(?,?,'Test','A',1,1) returning id",
		[org, site],
	);
	const zone = await value<number>(
		"insert into energy_zone(organization_id,energy_site_id,code,name) values(?,?,'T','Test') returning id",
		[org, energy],
	);
	await rows(
		"insert into energy_alert(organization_id,energy_site_id,zone_id,key,metric,severity,threshold,measured,at,order_id,order_organization_id) values(?,?,?,'T','peak','high',1,2,123,?,?)",
		[org, energy, zone, work, org],
	);
	await rows(
		"insert into energy_consumer(organization_id,zone_id,name,rated_kw,equipment_id,equipment_organization_id) values(?,?,'Test',1,?,?)",
		[org, zone, unit, org],
	);
	await rows(
		"insert into energy_door(organization_id,energy_site_id,zone_id,code,name,kind,loss_kw,threshold_minutes,equipment_id,equipment_organization_id) values(?,?,?,'T','Test','door',1,1,?,?)",
		[org, energy, zone, unit, org],
	);
	await rows(
		"insert into equipment_document(organization_id,equipment_id,title,kind,object_key,content_type,size,filename) values(?,?,'Test','manual',?,'application/pdf',1,'unit.pdf')",
		[org, unit, doc],
	);
	const pointDefect = await value<number>(
		"insert into condition_point_defect(organization_id,checklist_point_id,equipment_id,severity,extent,intensity,updated_at) values(?,987654,?,'low',1,'low',123) returning id",
		[org, unit],
	);
	await rows(
		"insert into condition_defect_photo(organization_id,equipment_id,point_defect_id,object_key,content_type,size,position) values(?,?,?,?,'image/png',1,0)",
		[org, unit, pointDefect, org + "/conditions/point.png"],
	);
	await addComponent(unit);
});

async function addComponent(id: number) {
	const component = await value<number>(
		"insert into component(organization_id,equipment_id,number,name,position) values(?,?,?,'Test',0) returning id",
		[org, id, "test-" + id],
	);
	await rows(
		"insert into component_checkpoint(organization_id,component_id,template_item_id) values(?,?,1)",
		[org, component],
	);
	const condition = await value<number>(
		"insert into unit_condition(organization_id,equipment_id,component_id,score,source,order_id,order_organization_id,recorded_at) values(?,?,?,1,'manual',?,?,123) returning id",
		[org, id, component, work, org],
	);
	const defect = await value<number>(
		"insert into condition_defect(organization_id,condition_id,component_id,description,severity,extent,intensity,score,position) values(?,?,?,'Test','low',1,'low',1,0) returning id",
		[org, condition, component],
	);
	await rows(
		"insert into condition_defect_photo(organization_id,equipment_id,defect_id,object_key,content_type,size,position) values(?,?,?,?,'image/png',1,0)",
		[org, id, defect, key],
	);
}

function remove(table: typeof order | typeof equipment) {
	const type: "order" | "equipment" = table === order ? "order" : "equipment";
	return defineOperation<{ id: number }, null>({
		name: "test." + type,
		async apply(tx, { id }) {
			const subject = { type, id, label: String(id) };
			const kept = await captureRows(tx, table, id);
			await tx.delete(table).where(idInTenant(table, id));
			await recordActivity(tx, { action: "deleted", subject });
			return { subject, rows: kept, state: null, undoable: true };
		},
		undo: (tx, { rows }) => restoreRows(tx, rows),
	});
}

const keep = async (table: typeof order | typeof equipment, id: number) =>
	(await runOperation(remove(table), { id })).undo!.token;
const back = (token: string) => undoToken(token, [remove(order), remove(equipment)]);
const keptId = (token: string) =>
	value<number>("select deletion_id from undo_step where token=?", [token]);

for (const table of [order, equipment]) {
	test(getTableName(table) + " has a fixture for every cascade and cleared reference", () =>
		as(north.owner, async () => {
			const before = await tenantDump(org);
			const token = await keep(table, table === order ? work : unit);
			const { deletionRow } = core;
			const captured = await db
				.select({
					table: deletionRow.tableName,
					cleared: deletionRow.cleared,
					values: deletionRow.values,
				})
				.from(deletionRow)
				.where(and(inTenant(deletionRow), eq(deletionRow.deletionId, await keptId(token))));
			const names = checkClosure(table, captured);
			expect(new Set(captured.map((r) => r.table))).toEqual(names);
			const after = await tenantDump(org);
			for (const name of names) expect(after[name], name).not.toEqual(before[name]);
			await back(token);
			expect(await tenantDump(org)).toEqual(before);
		}),
	);
}

test("South cannot capture or restore North's rows", async () => {
	const kept = await as(north.owner, () =>
		db.transaction((tx) => captureRows(tx, equipment, unit)),
	);
	await as(south.owner, async () => {
		expect(await db.transaction((tx) => captureRows(tx, equipment, unit))).toEqual([]);
		await expect(db.transaction((tx) => restoreRows(tx, kept))).rejects.toThrow(
			m.common_undo_unavailable(),
		);
	});
});

test("relink only the dock key that is still entirely clear", () =>
	as(north.owner, async () => {
		const token = await keep(equipment, unit);
		await rows("update dock_position set door_id=?,door_organization_id=? where id=?", [
			other,
			org,
			dock,
		]);
		await back(token);
		expect(await rows("select door_id,leveller_id from dock_position where id=?", [dock])).toEqual([
			{ door_id: other, leveller_id: unit },
		]);
	}));

test("the next order skips a kept number", () =>
	as(north.owner, async () => {
		const id = await addOrder("ORD-2026-90000");
		const token = await keep(order, id);
		const result = await submit(createOrder, {
			customerId: String(customer),
			equipmentIds: [],
			engineerId: "",
			type: "repair",
			status: "quote",
			priority: "normal",
			description: "Another",
			scheduledFor: "",
			scheduledTime: "",
			laborHours: 0,
		});
		expect(result.status).toBe(303);
		expect(
			await value('select number from "order" where organization_id=? order by id desc limit 1', [
				org,
			]),
		).toMatch(/-90001$/);
		await back(token);
		expect(await value('select number from "order" where id=?', [id])).toBe("ORD-2026-90000");
	}));

test.each(["missing parent", "serial taken"])(
	"%s leaves the deletion and all live rows intact",
	(reason) =>
		as(north.owner, async () => {
			const id = await addUnit(reason);
			const category = await value<number>(
				"insert into equipment_category(organization_id,name,position) values(?,?,99) returning id",
				[org, reason],
			);
			await rows("update equipment set category_id=? where id=?", [category, id]);
			const token = await keep(equipment, id);
			if (reason === "missing parent")
				await rows("delete from equipment_category where id=?", [category]);
			else await addUnit(reason);
			const before = await tenantDump(org);
			await expect(back(token)).rejects.toThrow(m.common_undo_no_room({ label: String(id) }));
			expect(await tenantDump(org)).toEqual(before);
			expect(await keptId(token)).toBeTruthy();
		}),
);

test("a child id taken since rolls back even its restored parent", () =>
	as(north.owner, async () => {
		const id = await addOrder("ORD-2026-83000");
		const note = await value<number>(
			"insert into order_note(organization_id,order_id,text) values(?,?,'original') returning id",
			[org, id],
		);
		const token = await keep(order, id);
		await rows(
			"insert into order_note(id,organization_id,order_id,text) values(?,?,?,'replacement')",
			[note, org, work],
		);
		await expect(back(token)).rejects.toThrow(m.common_undo_no_room({ label: String(id) }));
		expect(await value('select count(*) from "order" where id=?', [id])).toBe(0);
		expect(await value("select text from order_note where id=?", [note])).toBe("replacement");
		expect(await keptId(token)).toBeTruthy();
	}));

test("the next operation expires only its own tenant's unclaimed deletions", async () => {
	const id = await addUnit("expired");
	const token = await as(north.owner, () => keep(equipment, id));
	const deletion = await keptId(token);
	await rows("update deletion set kept_until=0 where id=?", [deletion]);
	await rows("delete from undo_step where token=?", [token]);
	expect(await as(south.owner, () => clean(31))).toBe(0);
	const next = await addUnit("next");
	await as(north.owner, async () => {
		const offer = await keep(equipment, next);
		expect(await value("select count(*) from deletion where id=?", [deletion])).toBe(0);
		await back(offer);
	});
});

test("restore refuses null in a required column and applies its default only when absent", () =>
	as(north.owner, async () => {
		const id = await addOrder("ORD-2026-81000");
		const token = await keep(order, id);
		const deletion = await keptId(token);
		const refusal = m.common_undo_no_room({ label: String(id) });
		const edit = (expression: string) =>
			rows(`update deletion_row set "values"=${expression} where deletion_id=?`, [deletion]);
		await edit(`json_set("values",'$.obsolete',1)`);
		await expect(back(token)).rejects.toThrow(refusal);
		await edit(`json_remove("values",'$.obsolete','$.description')`);
		await expect(back(token)).rejects.toThrow(refusal);
		await edit(`json_set("values",'$.description','Test','$.labor_hours',null)`);
		await expect(back(token)).rejects.toThrow(refusal);
		expect(await keptId(token)).toBe(deletion);
		await edit(`json_remove("values",'$.labor_hours')`);
		await back(token);
		expect(await value('select labor_hours from "order" where id=?', [id])).toBe(0);
	}));

const clean = (days: number) =>
	db.transaction((tx) => deleteOldDeletions(tx, Temporal.Now.instant().add({ hours: days * 24 })));
test("a step protects a deletion, an account does not own it", async () => {
	const id = await addUnit("account");
	const token = await as(north.admin, () => keep(equipment, id));
	const deletion = await keptId(token);
	await as(north.owner, async () => {
		expect(await clean(31)).toBe(0);
		await rows("delete from user where id=(select user_id from undo_step where token=?)", [token]);
		expect(await keptId(token)).toBeUndefined();
		expect(await clean(29)).toBe(0);
		expect(await value("select count(*) from deletion_row where deletion_id=?", [deletion])).toBe(
			1,
		);
		expect(await clean(31)).toBe(1);
		expect(await value("select count(*) from deletion_row where deletion_id=?", [deletion])).toBe(
			0,
		);
	});
});

// A component's photo, which another may share, is condition's `photo-cleanup.spec.ts`'s.
test("the sweeps keep files until the last kept reference goes", () =>
	as(north.owner, async () => {
		const { bucket, objects } = memoryBucket();
		const store = bucketStore(bucket);
		for (const file of [doc, photo])
			objects.set(file, { value: new Uint8Array(1), uploaded: new Date(0) });
		const tokens = [await keep(order, work), await keep(equipment, unit)];
		const now = Temporal.Now.instant();
		const sweep = async () => {
			await sweepOrderPhotos(now, store);
			await unitDocuments.sweep(now, store);
		};
		await sweep();
		expect(objects.size).toBe(2);
		expect(
			await db.transaction((tx) => heldKeys(tx, [key, ...Array<string>(101).fill("unknown")])),
		).toEqual([key]);
		for (const token of tokens) await rows("delete from undo_step where token=?", [token]);
		expect(await clean(31)).toBe(2);
		await sweep();
		expect(objects.size).toBe(0);
	}));
