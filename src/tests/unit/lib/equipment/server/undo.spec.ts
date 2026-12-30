/**
 * Deleting a unit and undoing it: everything a unit can have comes back as it was, also what other
 * records said of it; nobody finds it meanwhile; and what can't be deleted keeps nothing.
 */
import { beforeAll, expect, test } from "vite-plus/test";

import { getSubjectActivity } from "#lib/components/activity/activity.remote.ts";
import { deleteEquipment, getEquipment } from "#lib/equipment/equipment.remote.ts";
import {
	bulkDeleteEquipment,
	getEquipmentList,
} from "#lib/equipment/list/equipment-list.remote.ts";
import { equipmentList } from "#lib/equipment/list/equipment-list.ts";
import { moduleIds } from "#lib/modules/ids.ts";
import { operations } from "#lib/server/undo/operations.ts";
import { restoreDeletion } from "#lib/server/undo/restore.ts";
import { getPortalUnit } from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import { undo } from "#routes/office/undo.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	south,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { keptOf, tenantDump } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
let customer: number;
let made = 0;

beforeAll(async () => {
	for (const id of moduleIds)
		await rows("insert or ignore into organization_module(organization_id,module_id) values(?,?)", [
			org,
			id,
		]);
	customer = await value<number>(
		"select customer_id from portal_contact p join user u on u.id=p.user_id where p.organization_id=? and u.email=?",
		[org, north.customer.email],
	);
});

/** A unit of the portal contact's customer with everything a unit can have, and no orders. */
async function full() {
	const serial = `UNDO-${++made}`;
	const id = await value<number>(
		`insert into equipment(organization_id,serial_number,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until,qr_token)
		 select organization_id,?,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until,?
		 from equipment where customer_id=? and organization_id=? limit 1 returning id`,
		[serial, `token-${serial}`, customer, org],
	);
	const site = await value<number>("select site_id from equipment where id=?", [id]);
	await rows(
		"insert into equipment_document(organization_id,equipment_id,title,kind,object_key,content_type,size,filename) values(?,?,'Manual','manual',?,'application/pdf',1,'unit.pdf')",
		[org, id, `${org}/equipment/${serial}.pdf`],
	);
	const component = await value<number>(
		"insert into component(organization_id,equipment_id,number,name,position) values(?,?,?,'Spring',0) returning id",
		[org, id, serial],
	);
	const condition = await value<number>(
		"insert into unit_condition(organization_id,equipment_id,component_id,score,source,recorded_at) values(?,?,?,1,'manual',123) returning id",
		[org, id, component],
	);
	const defect = await value<number>(
		"insert into condition_defect(organization_id,condition_id,component_id,description,severity,extent,intensity,score,position) values(?,?,?,'Worn','low',1,'low',1,0) returning id",
		[org, condition, component],
	);
	await rows(
		"insert into condition_defect_photo(organization_id,equipment_id,defect_id,object_key,content_type,size,position) values(?,?,?,?,'image/png',1,0)",
		[org, id, defect, `${org}/conditions/${serial}.png`],
	);
	await rows(
		"insert into maintenance_plan(organization_id,equipment_id,order_type,description,interval_months,next_due_on,anchor_day) values(?,?,'repair','Yearly',6,'2027-01-01',1)",
		[org, id],
	);
	const dock = await value<number>(
		"insert into dock_position(organization_id,site_id,code,door_id,door_organization_id) values(?,?,?,?,?) returning id",
		[org, site, serial, id, org],
	);
	return { id, serial, dock };
}

const remove = (id: number, actor = north.member) =>
	as(actor, () => submit(deleteEquipment, { id: String(id) }));
const back = (token: string) => as(north.member, () => call(undo, { token }));
const exists = async (id: number) =>
	(await value<number>("select count(*) from equipment where id=?", [id])) === 1;
const kept = () => value<number>("select count(*) from deletion where organization_id=?", [org]);

test.each(["on", "off"])("a unit comes back with everything it had, modules %s", async (state) => {
	const { id, serial, dock } = await full();
	const run = async () => {
		const before = await tenantDump(org);
		const answer = await remove(id);
		expect(answer).toMatchObject({
			status: 200,
			data: { location: "/equipment", undo: { records: 1 } },
		});
		const gone = await tenantDump(org);
		for (const table of [
			"equipment",
			"equipment_document",
			"component",
			"unit_condition",
			"condition_defect",
			"condition_defect_photo",
			"maintenance_plan",
		])
			expect(gone[table].length, table).toBeLessThan(before[table].length);
		expect(await value("select door_id from dock_position where id=?", [dock])).toBeNull();

		expect(await back(answer.data!.undo!.token)).toMatchObject({
			status: 200,
			data: {
				done: 1,
				link: { type: "equipment", target: { id: String(id), label: serial } },
			},
		});
		expect(await tenantDump(org)).toEqual(before);

		await remove(id);
		const deletion = await keptOf("equipment", id);
		await as(north.owner, () => restoreDeletion(deletion, operations()));
		expect(await tenantDump(org)).toEqual(before);
	};
	await (state === "on" ? run() : withoutModule("north", "condition", run));
});

test("one that changes more is refused from the page, and only kept in bulk", async () => {
	const { id, serial } = await full();
	const before = await tenantDump(org);
	const keeping = await kept();
	await rows(
		`create trigger second_entry after delete on equipment begin
		 insert into activity(organization_id,user_name,action,subject_type,subject_id,subject_label)
		 values(old.organization_id,'Hook','updated','customer',old.customer_id,'CUST'); end`,
	);
	try {
		expect(await remove(id)).toMatchObject({
			status: 400,
			issues: [{ message: "This change can't be undone" }],
		});
		expect(await tenantDump(org)).toEqual(before);
		expect(await kept()).toBe(keeping);

		const result = await as(north.member, () => data(bulkDeleteEquipment, { ids: [id] }));
		expect(result).toMatchObject({ done: 1, final: [{ label: serial, reason: "more_changed" }] });
		expect(result.undo).toBeUndefined();
		expect(await exists(id)).toBe(false);
		expect(await kept()).toBe(keeping + 1);
	} finally {
		await rows("drop trigger second_entry");
	}
});

test("two deleted together come back together, without a link", async () => {
	const ids = [(await full()).id, (await full()).id];
	const before = await tenantDump(org);
	const result = await as(north.member, () => data(bulkDeleteEquipment, { ids }));
	expect(result).toMatchObject({ done: 2, undo: { records: 2 } });
	const undone = await back(result.undo!.token);
	expect(undone).toMatchObject({ status: 200, data: { done: 2 } });
	expect(undone.data).not.toHaveProperty("link");
	expect(await tenantDump(org)).toEqual(before);
});

test("nobody finds it while it can come back, and everybody does after", async () => {
	const { id, serial } = await full();
	const query = {
		q: serial,
		filters: {},
		sort: [],
		group: null,
		pageIndex: 0,
		pageSize: equipmentList.pageSize,
	};
	const seen = async () => ({
		list: (await as(north.owner, () => data(getEquipmentList, query))).rowCount,
		page: (await as(north.owner, () => call(getEquipment, serial))).status,
		portal: (await as(north.customer, () => call(getPortalUnit, serial))).status,
	});
	expect(await seen()).toEqual({ list: 1, page: 200, portal: 200 });
	const answer = await remove(id);
	expect(await seen()).toEqual({ list: 0, page: 404, portal: 404 });
	expect(await remove(id)).toMatchObject({ status: 404 });
	expect(await back(answer.data!.undo!.token)).toMatchObject({ status: 200 });
	expect(await seen()).toEqual({ list: 1, page: 200, portal: 200 });

	const history = await as(north.owner, () =>
		data(getSubjectActivity, { type: "equipment", id: String(id) }),
	);
	expect(history.map((entry) => entry.action)).toEqual(["undone", "deleted"]);
	for (const entry of history)
		expect(entry.subject.target).toEqual({ id: String(id), label: serial });
});

test("a unit with orders, or another tenant's, is refused as before and keeps nothing", async () => {
	const busy = await value<number>(
		"select equipment_id from order_unit where organization_id=? limit 1",
		[org],
	);
	const { id } = await full();
	const before = await tenantDump(org);
	const keeping = await value<number>("select count(*) from deletion");
	expect(await remove(busy)).toMatchObject({
		status: 400,
		issues: [{ message: expect.stringContaining("order") }],
	});
	const bulk = await as(north.member, () => data(bulkDeleteEquipment, { ids: [busy] }));
	expect(bulk).toMatchObject({ done: 0, skipped: [{ reason: expect.stringContaining("order") }] });
	expect(bulk.undo).toBeUndefined();
	expect(await remove(id, south.owner)).toMatchObject({ status: 404 });
	expect(await tenantDump(org)).toEqual(before);
	expect(await value("select count(*) from deletion")).toBe(keeping);
});
