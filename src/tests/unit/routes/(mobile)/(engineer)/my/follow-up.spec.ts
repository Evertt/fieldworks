import { beforeAll, expect, test } from "vite-plus/test";

import { getWorkCheck } from "#lib/orders/detail/work-check.remote.ts";
import { getOrder, saveOrderType } from "#lib/orders/remotes.ts";
import { followUp, getFollowUpOptions } from "#routes/(mobile)/(engineer)/my/follow-up.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	shltr,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const org = organizationId("shltr");
let job: number;
let door: number;
let other: number;
let point: number;
let roller: number;
let photo: number;
let siblingPhoto: number;
const request = () => ({
	kind: "unit",
	id: String(door),
	sourceOrderId: String(job),
	pointId: String(point),
	type: "repair",
	description: "Replace the roller on D-17",
	clientKey: crypto.randomUUID(),
});
const send = (input: Record<string, unknown>) => as(shltr.engineer, () => submit(followUp, input));
const options = () => ({ kind: "unit" as const, id: door, sourceOrderId: job, pointId: point });
const read = () => as(shltr.engineer, () => data(getFollowUpOptions, options()));

async function addPhoto(unitId: number, position: number) {
	const id = await value<number>(
		`insert into order_photo(organization_id,order_id,position,object_key,content_type,size,scope)
		 values(?,?,?,?,'image/png',100,'internal') returning id`,
		[org, job, position, `photo-${position}`],
	);
	await rows(
		`insert into order_photo_unit(organization_id,photo_id,order_id,equipment_id,site_id)
		 select organization_id,?,?,id,site_id from equipment where id=?`,
		[id, job, unitId],
	);
	return id;
}

beforeAll(async () => {
	job = await value<number>(
		`select o.id from "order" o join engineer e on o.engineer_id = e.id join user u on e.user_id = u.id
		 where o.organization_id = ? and u.email = ? and o.status = 'scheduled'
		 and (select count(*) from checklist where order_id = o.id) = 16 limit 1`,
		[org, shltr.engineer.email],
	);
	await rows(`update "order" set status = 'in_progress' where id = ?`, [job]);
	const [first, second] = await rows<{ id: number; equipment_id: number }>(
		"select id, equipment_id from checklist where order_id = ? order by id",
		[job],
	);
	door = first.equipment_id;
	other = second.equipment_id;
	await rows("update equipment set serial_number='D-17' where id=?", [door]);
	point = await value<number>(
		`insert into checklist_result(organization_id, checklist_id, template_item_id, text, position, result, remark)
		 values(?, ?, 900001, 'Lower roller', 999, 'nok', 'Wear on D-17') returning id`,
		[org, first.id],
	);
	roller = await value<number>(
		`insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,'R-17','Roller','pcs',100,2) returning id`,
		[org],
	);
	const component = await value<number>(
		`insert into component(organization_id,equipment_id,number,name,material_id,position)
		values(?,?,'R-17','Roller',?,0) returning id`,
		[org, door, roller],
	);
	await rows("insert into component_checkpoint values(?, ?, 900001)", [org, component]);
	await addPhoto(door, 0);
	photo = await addPhoto(door, 1);
	await rows("insert into checklist_photo(organization_id,photo_id,point_id) values(?,?,?)", [
		org,
		photo,
		point,
	]);
	siblingPhoto = await addPhoto(other, 2);
});

test("one rejected point on a sixteen-unit visit creates one request with internal evidence, even on retry", async () => {
	const choices = await read();
	expect(choices.materials).toEqual([{ id: roller, sku: "R-17", name: "Roller" }]);
	expect(choices.photos[0]).toEqual({ id: photo, linked: true });
	expect(choices.photos.map((item) => item.id)).not.toContain(siblingPhoto);
	const input = { ...request(), materialIds: [String(roller)], photoIds: [String(photo)] };
	const original = await send(input);
	expect(original.status).toBe(200);
	if (!original.data) throw new Error("Missing order number");
	expect(await send(input)).toMatchObject({ status: 200, data: original.data });
	expect((await send({ ...input, description: "Changed" })).status).toBe(400);
	expect(await value('select count(*) from "order" where description=?', [input.description])).toBe(
		1,
	);
	const made = await as(shltr.owner, () => data(getOrder, original.data!));
	expect(made.order.status).toBe("awaiting_acceptance");
	expect(made.order.units.map((unit) => unit.id)).toEqual([door]);
	expect(made.order.siteId).toBe(made.order.units[0].site.id);
	expect(made.request?.followUp).toMatchObject({
		source: { id: job },
		unit: { id: door, serial: "D-17" },
		finding: { id: point, text: "Lower roller", remark: "Wear on D-17" },
		photoIds: [photo],
		parts: choices.materials,
	});
	expect(made.photos).toEqual([]);
	expect(await value("select count(*) from order_line where order_id=?", [made.order.id])).toBe(0);
	expect(await value("select stock from material where id=?", [roller])).toBe(2);
	await rows("delete from order_photo where id=?", [photo]);
	expect(await send(input)).toMatchObject({ status: 200, data: original.data });
	const current = await as(shltr.owner, () => data(getOrder, original.data!));
	expect(current.request?.followUp?.photoIds).toEqual([]);
});

test("foreign, stale or mismatched evidence cannot be attached, or silently widen the work", async () => {
	const input = request();
	const foreign = await value<number>(
		`insert into order_photo(organization_id,order_id,position,object_key,content_type,size)
		select organization_id,id,0,'other-photo','image/png',100 from "order" where organization_id=? limit 1 returning id`,
		[organizationId("north")],
	);
	expect(foreign).toBeGreaterThan(0);
	expect(await as(north.engineer, () => call(getFollowUpOptions, options()))).toMatchObject({
		status: 404,
	});
	for (const change of [
		{ id: String(other) },
		{ kind: "order", id: String(job) },
		{ sourceOrderId: undefined },
		{ photoIds: [String(foreign)] },
		{ photoIds: [String(siblingPhoto)] },
		{ materialIds: [String(roller + 100000)] },
	])
		expect((await send({ ...input, ...change })).status).toBe(400);
	await rows("update checklist_result set result='ok' where id=?", [point]);
	try {
		expect((await send(input)).status).toBe(400);
	} finally {
		await rows("update checklist_result set result='nok' where id=?", [point]);
	}
	expect(
		await value("select count(*) from order_creation where client_key=?", [input.clientKey]),
	).toBe(0);
});

test("only comparable labour and explicit impact suggest a plan, corrections belong to the request", async () => {
	await rows(
		`update "order" set type='other' where type='repair' and status in ('completed','invoiced')
		and id in (select order_id from order_unit where equipment_id=?)`,
		[door],
	);
	const repair = async (number: string, hours: number) => {
		const id = await value<number>(
			`insert into "order"(organization_id, number, customer_id, engineer_id, type, status, priority, description, labor_hours,completed_at)
			select organization_id, ?,customer_id, engineer_id, 'repair','completed',priority,'Previous repair',?,unixepoch() from "order"
			where id = ? returning id`,
			[number, hours, job],
		);
		await rows(
			`insert into order_unit(organization_id, order_id, customer_id, equipment_id, position)
			select organization_id, ?, customer_id, equipment_id, 0 from order_unit where order_id = ? and equipment_id = ?`,
			[id, job, door],
		);
	};
	expect((await read()).estimate).toBeNull();
	await repair("REPAIR-0", 0);
	await repair("REPAIR-1", 1);
	await repair("REPAIR-2", 1.5);
	expect((await read()).estimate).toBeNull();
	await repair("REPAIR-3", 4);
	expect((await read()).estimate).toEqual({ minutes: 90, sample: 3 });
	expect((await read()).priority).toBeUndefined();
	const remark = (text: string) =>
		rows("update checklist_result set remark=? where id=?", [text, point]);
	await remark("No longer unsafe.");
	expect((await read()).priority).toBeUndefined();
	await remark("Deur gaat niet open.");
	expect((await read()).priority).toBe("high");
	await remark("Door won’t open.");
	expect((await read()).priority).toBe("high");
	await remark("Unsafe to use.");
	expect((await read()).priority).toBe("urgent");
	const original = () => rows('select * from "order" where id=?', [job]);
	const before = await original();
	const input = {
		...request(),
		description: "Repair the safety stop",
		estimatedMinutes: 75,
		priority: "high",
	};
	expect((await send({ ...input, estimatedMinutes: -1 })).status).toBe(400);
	expect((await send({ ...input, priority: "unknown" })).status).toBe(400);
	const result = await send(input);
	expect(result.status).toBe(200);
	if (!result.data) throw new Error("Missing order number");
	const made = await as(shltr.owner, () => data(getOrder, result.data!));
	expect(made.request?.followUp?.estimatedMinutes).toBe(75);
	expect(made.order).toMatchObject({
		priority: "high",
		laborHours: 0,
		status: "awaiting_acceptance",
	});
	expect(await original()).toEqual(before);
	expect(await value("select stock from material where id=?", [roller])).toBe(2);
	expect(await value("select count(*) from order_line where order_id=?", [made.order.id])).toBe(0);
	await remark("Wear on D-17");
});

test("the office sees the field decision and can still spot a different rejected point", async () => {
	const visit = await send({
		kind: "order",
		id: String(job),
		type: "repair",
		description: "Inspect wiring",
		priority: "",
	});
	if (!visit.data) throw new Error("Missing visit request");
	const manual = await as(shltr.owner, () => data(getOrder, visit.data!));
	expect(manual.request?.followUp?.estimatedMinutes).toBeUndefined();
	const requested = await send({ ...request(), description: "Repair lower roller" });
	if (!requested.data) throw new Error("Missing order number");
	const number = await value<string>(
		`update "order" set status='completed', completed_at=unixepoch() where id=? returning number`,
		[job],
	);
	const check = () => as(shltr.owner, () => data(getWorkCheck, number));
	const extra = await value<number>(
		`insert into checklist_result(organization_id, checklist_id, template_item_id, text, position, result, remark)
		 select organization_id, id, 900002, 'Upper hinge', 1000, 'nok', 'Replace hinge' from checklist where order_id=? and equipment_id=? returning id`,
		[job, other],
	);
	try {
		const first = await check();
		expect(first?.requested).toContainEqual(
			expect.objectContaining({
				status: "awaiting_acceptance",
				serial: "D-17",
				finding: { id: point, text: "Lower roller", remark: "Wear on D-17" },
			}),
		);
		expect(first?.followUp?.description).toContain("Upper hinge");
		await rows("delete from checklist_result where id=?", [extra]);
		await rows(`update "order" set status='cancelled' where number=? and organization_id=?`, [
			requested.data,
			org,
		]);
		const next = await check();
		expect(next?.requested.find((item) => item.number === requested.data)?.status).toBe(
			"cancelled",
		);
		expect(next?.followUp).toBeNull();
	} finally {
		await rows(`update "order" set status='in_progress',completed_at=null where id=?`, [job]);
	}
});

test("without Materials the finding still works, while stale selections are refused", async () => {
	await withoutModule("shltr", "materials", async () => {
		expect((await read()).materials).toEqual([]);
		const input = request();
		expect((await send({ ...input, materialIds: [String(roller)] })).status).toBe(400);
		expect((await send(input)).status).toBe(200);
	});
});

test("planning needs permission and uses the same durable receipt", async () => {
	const input = { ...request(), day: "2027-01-05", time: "11:00" };
	expect((await send(input)).status).toBe(400);
	expect(
		await as(shltr.owner, () =>
			submit(saveOrderType, { type: "repair", names: { en: "", nl: "" }, selfPlan: true }),
		),
	).toMatchObject({ status: 200 });
	const result = await send(input);
	expect(result.status).toBe(200);
	if (!result.data) throw new Error("Missing order number");
	expect(await send(input)).toMatchObject({ status: 200, data: result.data });
	const made = await as(shltr.owner, () => data(getOrder, result.data!));
	expect(made.order.status).toBe("scheduled");
	expect(made.request?.followUp?.finding?.id).toBe(point);
	expect(made.order.units.map((unit) => unit.id)).toEqual([door]);
});

test("older order-only forms still inherit every unit", async () => {
	const result = await send({
		kind: "order",
		id: String(job),
		description: "Inspect all doors",
		type: "repair",
	});
	expect(result.status).toBe(200);
	if (!result.data) throw new Error("Missing order number");
	const made = await as(shltr.owner, () => data(getOrder, result.data!));
	expect(made.order.units).toHaveLength(16);
});

test("untagged photos belong to one unit only on an unambiguous single-unit job", async () => {
	const source = await value<number>(
		`insert into "order"(organization_id, number, customer_id, engineer_id, type, status, priority, description)
		 select organization_id, 'SINGLE', customer_id, engineer_id, type, status, priority, description from "order"
		 where id = ? returning id`,
		[job],
	);
	await rows(
		`insert into order_unit(organization_id, order_id, customer_id, equipment_id, position)
		 select organization_id, ?, customer_id, equipment_id, 0 from order_unit where order_id = ? and equipment_id = ?`,
		[source, job, door],
	);
	for (const orderId of [source, job]) {
		const id = await value<number>(
			`insert into order_photo(organization_id,order_id,position,object_key,content_type,size)
		values(?,?,3,?,'image/png',100) returning id`,
			[org, orderId, `legacy-${orderId}`],
		);
		const query = { kind: "unit" as const, id: door, sourceOrderId: orderId };
		const choice = await as(shltr.engineer, () => data(getFollowUpOptions, query));
		expect(choice.photos.some((item) => item.id === id)).toBe(orderId === source);
		const result = await send({
			...request(),
			sourceOrderId: String(orderId),
			pointId: undefined,
			photoIds: [String(id)],
		});
		expect(result.status).toBe(orderId === source ? 200 : 400);
		if (result.data) {
			const made = await as(shltr.owner, () => data(getOrder, result.data!));
			expect(made.request?.followUp?.photoIds).toEqual([id]);
		}
	}
});
