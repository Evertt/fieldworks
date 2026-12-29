import { expect, test } from "vite-plus/test";

import { bulkDeleteCustomers, deleteCustomer } from "#lib/customers/customers.remote.ts";
import { removeCustomer } from "#lib/customers/server/customers.ts";
import { deleteEngineer } from "#lib/engineers/engineers.remote.ts";
import { deleteEquipmentCategory } from "#lib/equipment/categories/categories.remote.ts";
import { customer, engineer, equipmentCategory } from "#lib/server/db/schema.ts";
import { recordDelete } from "#lib/server/records.ts";
import { undoToken } from "#lib/server/undo/undo.ts";
import {
	as,
	asSystem,
	north,
	organizationId,
	rows,
	value,
	submit,
	data,
} from "#unit/lib/server/harness/index.ts";

import { checkRemoval, tenantDump } from "./round-trip.test-support.ts";

const org = organizationId("north");
const addCustomer = (code: string) =>
	value<number>(
		"insert into customer(organization_id,code,name,contact_name,email,phone,city,country,segment) values(?,?,'Undo','Jo','jo@example.com','123','Ede','NL','industrial') returning id",
		[org, code],
	);

test("a system removal keeps the deleted rows without a user step", async () => {
	const id = await addCustomer("AUTO");
	expect(await asSystem("north", () => removeCustomer(id))).toEqual({ changed: true });
	expect(
		await rows("select id from customer where organization_id = ? and id = ?", [org, id]),
	).toEqual([]);
	expect(
		await rows(
			`select r.table_name, json_extract(r."values", '$.code') as code
		 from deletion d join deletion_row r on r.organization_id=d.organization_id and r.deletion_id=d.id
		 where d.organization_id=? and d.subject_type='customer' and d.subject_id=?`,
			[org, id],
		),
	).toEqual([{ table_name: "customer", code: "AUTO" }]);
	expect(
		await rows(
			"select id from undo_step where organization_id=? and subject_type='customer' and subject_id=?",
			[org, id],
		),
	).toEqual([]);
});

test("a confirmed removal succeeds even if a second entry rules out Undo", async ({
	onTestFinished,
}) => {
	const id = await addCustomer("FINAL");
	await rows(`create trigger also_log after insert on activity
		when new.subject_type='customer' and new.action='deleted'
		begin
			insert into activity (organization_id, user_name, action, subject_type, subject_id, subject_label)
			values (new.organization_id, '', 'updated', new.subject_type, new.subject_id, new.subject_label);
		end`);
	onTestFinished(async () => {
		await rows("drop trigger also_log");
	});
	const answer = await as(north.owner, () => submit(deleteCustomer, { id: String(id) }));
	expect(answer).toMatchObject({ status: 200, data: { location: "/customers" } });
	expect(answer.data?.undo).toBeUndefined();
	expect(
		await rows("select id from customer where organization_id = ? and id = ?", [org, id]),
	).toEqual([]);
});

test("customer with access notes, portal access and the modules' site and customer records", () =>
	as(north.owner, async () => {
		const id = await addCustomer("UNDO");
		await rows(
			"insert into customer_manager(organization_id,customer_id,member_id) select organization_id,?,id from member where organization_id=? and role='owner' limit 1",
			[id, org],
		);
		const site = await value<number>(
			"insert into customer_site(organization_id,customer_id,name,city,country,access_notes) values(?,?,'Depot','Ede','NL','Ask for Jo') returning id",
			[org, id],
		);
		const contact = await value<number>(
			"insert into portal_contact(organization_id,customer_id,email,user_id,all_sites) select ?,?,email,id,0 from user where email=? returning id",
			[org, id, north.member.email],
		);
		await rows(
			"insert into portal_contact_site(organization_id,contact_id,customer_id,site_id) values(?,?,?,?)",
			[org, contact, id, site],
		);
		await rows(
			"insert into partner_account(organization_id,customer_id,accepted_on) values(?,?,'2026-01-01')",
			[org, id],
		);
		const trip = await value<number>(
			"insert into transport_trip(organization_id,number,customer_id,pallets,starts_at,ends_at) values(?,'UNDO',?,1,100,200) returning id",
			[org, id],
		);
		await rows(
			"insert into transport_stop(organization_id,trip_id,position,kind,name,planned_at,pallets) values(?,?,0,'delivery','Depot',150,1)",
			[org, trip],
		);
		await rows(
			"insert into transport_pallet(organization_id,barcode,customer_id,weight_kg,colli) values(?,'UNDO',?,10,1)",
			[org, id],
		);
		const order = await value<number>(
			"insert into shop_order(organization_id,number,customer_id,total) values(?,'UNDO',?,100) returning id",
			[org, id],
		);
		await rows(
			"insert into shop_order_line(organization_id,order_id,material_id,sku,name,quantity,unit_price) select organization_id,?,id,sku,name,1,100 from material where organization_id=? limit 1",
			[order, org],
		);
		const automation = await value<number>(
			"insert into automation(organization_id,name,enabled,trigger,to_customer,to_reporter,to_engineers,alert) values(?,'Undo',1,'order',0,0,0,0) returning id",
			[org],
		);
		await rows(
			"insert into automation_customer(organization_id,automation_id,customer_id) values(?,?,?)",
			[org, automation, id],
		);
		await rows(
			"insert into partner_customer(organization_id,peer,source,customer_id) values(?,?,1,?)",
			[org, organizationId("shltr"), id],
		);
		await rows("insert into partner_site(organization_id,peer,source,site_id) values(?,?,'1',?)", [
			org,
			organizationId("shltr"),
			site,
		]);
		await rows(
			"insert into annual_budget(organization_id,customer_id,year,amount) values(?,?,2026,10000)",
			[org, id],
		);
		await addFormerSitePhoto(site);
		await addDock(site);
		await addEnergy(site);
		await checkRemoval(org, customer, id, () => submit(deleteCustomer, { id: String(id) }));
	}));

// A unit has moved on. Its photo still remembers the site where it was taken.
async function addFormerSitePhoto(site: number) {
	const [item] = await rows<{ order_id: number; equipment_id: number; point: number }>(
		`select c.order_id,c.equipment_id,r.id point from checklist c
 join checklist_result r on r.checklist_id=c.id and r.organization_id=c.organization_id
 where c.organization_id=? limit 1`,
		[org],
	);
	const photo = await value<number>(
		"insert into order_photo(organization_id,order_id,position,object_key,content_type,size,scope) values(?,?,98765,?,'image/png',1,'internal') returning id",
		[org, item.order_id, org + "/orders/previous.png"],
	);
	await rows(
		"insert into order_photo_unit(organization_id,photo_id,order_id,equipment_id,site_id) values(?,?,?,?,?)",
		[org, photo, item.order_id, item.equipment_id, site],
	);
	await rows("insert into checklist_photo(organization_id,photo_id,point_id) values(?,?,?)", [
		org,
		photo,
		item.point,
	]);
}

async function addDock(site: number) {
	const location = await value<number>(
		"insert into equipment_location(organization_id,site_id,name,position) values(?,?,'Gate',0) returning id",
		[org, site],
	);
	await rows(
		"insert into location_document(organization_id,location_id,title,object_key,content_type,size,filename) values(?,?,'Floor',?,'application/pdf',3,'plan.pdf')",
		[org, location, org + "/location-documents/plan.pdf"],
	);
	const dock = await value<number>(
		"insert into dock_position(organization_id,site_id,code,location_id,location_organization_id) values(?,?,'UNDO',?,?) returning id",
		[org, site, location, org],
	);
	await rows("insert into dock_state(organization_id,dock_id) values(?,?)", [org, dock]);
	await rows("insert into dock_session(organization_id,dock_id,checked_in_at) values(?,?,100)", [
		org,
		dock,
	]);
	await rows(
		"insert into dock_event(organization_id,event_id,dock_id,type,at,outcome) values(?,'UNDO',?,'locked',100,'applied')",
		[org, dock],
	);
	await rows(
		"insert into dock_escalation(organization_id,dock_id,equipment_id,order_id) select organization_id,?,equipment_id,order_id from order_unit where organization_id=? limit 1",
		[dock, org],
	);
}

async function addEnergy(site: number) {
	const meter = await value<number>(
		"insert into energy_site(organization_id,site_id,name,meter_name,contracted_peak_kw,contracted_kwh_per_year) values(?,?,'Depot','Meter',5,100) returning id",
		[org, site],
	);
	const zone = await value<number>(
		"insert into energy_zone(organization_id,energy_site_id,code,name) values(?,?,'A','Hall') returning id",
		[org, meter],
	);
	const door = await value<number>(
		"insert into energy_door(organization_id,energy_site_id,zone_id,code,name,kind,loss_kw,threshold_minutes) values(?,?,?,'D','Gate','door',1,5) returning id",
		[org, meter, zone],
	);
	await rows("insert into energy_door_event(organization_id,door_id,at,open) values(?,?,100,1)", [
		org,
		door,
	]);
	await rows(
		"insert into energy_threshold(organization_id,zone_id,enabled,max_kw,max_kwh) values(?,?,1,10,20)",
		[org, zone],
	);
	await rows(
		"insert into energy_consumer(organization_id,zone_id,name,rated_kw) values(?,?,'Lights',1)",
		[org, zone],
	);
	await rows(
		"insert into energy_reading(organization_id,zone_id,start,avg_kw,peak_kw,kwh) values(?,?,100,2,3,1)",
		[org, zone],
	);
	await rows(
		"insert into energy_alert(organization_id,energy_site_id,zone_id,door_id,key,metric,severity,threshold,measured,at) values(?,?,?,?,'UNDO','door','warning',5,6,100)",
		[org, meter, zone, door],
	);
}

test("engineer with driver certificate", () =>
	as(north.owner, async () => {
		const id = await value<number>(
			"insert into engineer(organization_id,name,email,phone,specialty,region,hourly_rate,hired_at) select organization_id,'Undo','undo@example.com',phone,specialty,region,hourly_rate,hired_at from engineer where organization_id=? limit 1 returning id",
			[org],
		);
		await rows(
			"insert into transport_driver(organization_id,engineer_id,certificate_until) values(?,?,'2027-01-01')",
			[org, id],
		);
		await rows(
			'insert into order_colleague(organization_id,order_id,engineer_id) select organization_id,id,? from "order" where organization_id=? limit 1',
			[id, org],
		);
		await rows(
			'insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) select organization_id,id,?,0,1 from "order" where organization_id=? limit 1',
			[id, org],
		);
		await rows(
			`insert into schedule_stop(organization_id,engineer_id,order_id,day,position) select organization_id,?,id,'2026-03-10',1 from "order" where organization_id=? limit 1`,
			[id, org],
		);
		const tripId = await value<number>(
			"insert into trip(organization_id,description,required,stop_count) values(?,'Undo',1,1) returning id",
			[org],
		);
		await rows("insert into trip_offer(organization_id,trip_id,engineer_id) values(?,?,?)", [
			org,
			tripId,
			id,
		]);
		await checkRemoval(org, engineer, id, () => submit(deleteEngineer, { id: String(id) }));
	}));

test("where an engineer was goes for good with them", () =>
	as(north.owner, async () => {
		const id = await value<number>(
			"insert into engineer(organization_id,name,email,phone,specialty,region,hourly_rate,hired_at) select organization_id,'Gone','gone@example.com',phone,specialty,region,hourly_rate,hired_at from engineer where organization_id=? limit 1 returning id",
			[org],
		);
		await rows(
			"insert into engineer_position(organization_id,engineer_id,shares,latitude,longitude,at) values(?,?,1,52,5,100)",
			[org, id],
		);
		const kept = () =>
			value<number>("select count(*) from deletion_row where table_name='engineer_position'");
		const left = () =>
			value<number>("select count(*) from engineer_position where engineer_id=?", [id]);
		const { data: answer } = await submit(deleteEngineer, { id: String(id) });
		expect([await kept(), await left()]).toEqual([0, 0]);
		const { token } = (answer as { undo: { token: string } }).undo;
		expect(await undoToken(token, [recordDelete])).toMatchObject({ done: 1 });
		// They're back, and asked again.
		expect(await value("select name from engineer where id=?", [id])).toBe("Gone");
		expect(await left()).toBe(0);
	}));

test("equipment category with checklist template", () =>
	as(north.owner, async () => {
		const id = await value<number>(
			"insert into equipment_category(organization_id,name,position) values(?,'Undo',99) returning id",
			[org],
		);
		await rows(
			"insert into checklist_template_category(organization_id,category_id,template_id) select organization_id,?,id from checklist_template where organization_id=? limit 1",
			[id, org],
		);
		await checkRemoval(org, equipmentCategory, id, () =>
			submit(deleteEquipmentCategory, { id: String(id) }),
		);
	}));

test("a customer with units is refused and only the other customers share the bulk offer", () =>
	as(north.owner, async () => {
		const busy = await value<number>(
			"select customer_id from equipment where organization_id=? limit 1",
			[org],
		);
		const ids = [await addCustomer("UNDO1"), await addCustomer("UNDO2")];
		const before = await tenantDump(org);
		expect(await submit(deleteCustomer, { id: String(busy) })).toMatchObject({ status: 400 });
		expect(
			await rows(
				"select id from deletion where organization_id=? and subject_type='customer' and subject_id=?",
				[org, busy],
			),
		).toEqual([]);
		const result = await data(bulkDeleteCustomers, { ids: [busy, ...ids] });
		expect(result).toMatchObject({ done: 2, skipped: [expect.anything()], undo: { records: 2 } });
		expect(await undoToken(result.undo!.token, [recordDelete])).toMatchObject({ done: 2 });
		expect(await tenantDump(org)).toEqual(before);
	}));
