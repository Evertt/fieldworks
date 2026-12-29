/** The material picker on the engineer's sixteen-door inspection. */
import { beforeAll, expect, test } from "vite-plus/test";

import { getSuggestedMaterials } from "#modules/materials/portal/field-materials.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	shltr,
	south,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const org = organizationId("shltr");
const part = (sku: string) =>
	value<number>(
		"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,?,?,'pcs',100,2) returning id",
		[org, sku, sku],
	);

let job: number;
let point: number;
let serial: string;
let roller: number;
let kit: number;
const suggestions = () => as(shltr.engineer, () => data(getSuggestedMaterials, job));

beforeAll(async () => {
	job = await value<number>(
		`select o.id from "order" o join engineer e on o.engineer_id = e.id join user u on e.user_id = u.id
		 where o.organization_id = ? and u.email = ? and o.status = 'scheduled'
		 and (select count(*) from checklist where order_id = o.id) = 16 limit 1`,
		[org, shltr.engineer.email],
	);
	await rows(`update "order" set status = 'in_progress' where id = ?`, [job]);
	const [door, other] = await rows<{ id: number; equipment_id: number }>(
		"select id, equipment_id from checklist where order_id = ? order by id",
		[job],
	);
	serial = await value<string>("select serial_number from equipment where id = ?", [
		door.equipment_id,
	]);
	// A point copied before its template was retired. Two doors, two different rollers.
	const templateItem = 900001;
	point = await value<number>(
		`insert into checklist_result(organization_id, checklist_id, template_item_id, text, position, result)
		 values(?, ?, ?, 'Roller', 999, 'nok') returning id`,
		[org, door.id, templateItem],
	);
	kit = await part("Repair kit");
	roller = await part("Roller D-17");
	for (const [unit, id] of [
		[door.equipment_id, roller],
		[other.equipment_id, await part("Other roller")],
	]) {
		const component = await value<number>(
			`insert into component(organization_id, equipment_id, number, name, material_id, position)
			 values (?, ?, ?, 'Roller', ?, 0) returning id`,
			[org, unit, `Roller-${id}`, id],
		);
		await rows("insert into component_checkpoint values(?, ?, ?)", [org, component, templateItem]);
	}
	for (const id of [kit, roller]) {
		const product = await value<number>(
			`insert into shop_product(organization_id, material_id, category_id, unit)
			 select ?, ?, id, 'set' from shop_category where organization_id = ? limit 1 returning id`,
			[org, id, org],
		);
		await rows("insert into shop_product_checkpoint values(?, ?, ?)", [org, product, templateItem]);
	}
});

test("only the rejected door's roller, then the repair kit, each once", async () => {
	expect(await suggestions()).toEqual([
		{ id: roller, serial },
		{ id: kit, serial },
	]);
	expect(await withoutModule("shltr", "parts-shop", suggestions)).toEqual([{ id: roller, serial }]);
	expect(await withoutModule("shltr", "condition", suggestions)).toEqual([
		{ id: kit, serial },
		{ id: roller, serial },
	]);
	expect(await withoutModule("shltr", "checklists", suggestions)).toEqual([]);
	await rows("update checklist_result set result = 'ok' where id = ?", [point]);
	expect(await suggestions()).toEqual([]);
	await rows("update checklist_result set result = 'nok' where id = ?", [point]);
});

test("only this job's engineer, with Materials enabled", async () => {
	for (const viewer of [north.engineer, south.engineer]) {
		expect(await as(viewer, () => call(getSuggestedMaterials, job))).toMatchObject({ status: 404 });
	}
	expect(await as(shltr.customer, () => call(getSuggestedMaterials, job))).toMatchObject({
		status: 403,
	});
	expect(
		await withoutModule("shltr", "materials", () =>
			as(shltr.engineer, () => call(getSuggestedMaterials, job)),
		),
	).toMatchObject({ status: 404 });
	const other = await value<number>(
		`select o.id from "order" o where o.organization_id = ? and o.status = 'in_progress'
		 and o.engineer_id <> (select engineer_id from "order" where id = ?) limit 1`,
		[org, job],
	);
	expect(await as(shltr.engineer, () => call(getSuggestedMaterials, other))).toMatchObject({
		status: 404,
	});
});

test("a single unit keeps its own links after an unrelated rejection, never another tenant's", async () => {
	const door = await value<number>(
		"select equipment_id from checklist where order_id = ? order by id limit 1",
		[job],
	);
	const single = await value<number>(
		`insert into "order"(organization_id, number, customer_id, engineer_id, type, status, priority, description)
		 select organization_id, 'D-17', customer_id, engineer_id, type, status, priority, description from "order"
		 where id = ? returning id`,
		[job],
	);
	await rows(
		`insert into order_unit(organization_id, order_id, customer_id, equipment_id, position)
		 select organization_id, ?, customer_id, equipment_id, 0 from order_unit where order_id = ? and equipment_id = ?`,
		[single, job, door],
	);
	const book = await value<number>(
		`insert into checklist(organization_id, order_id, equipment_id, template_id, name, validity_months, kind)
		 select organization_id, ?, equipment_id, template_id, name, validity_months, kind from checklist
		 where order_id = ? and equipment_id = ? returning id`,
		[single, job, door],
	);
	await rows(
		`insert into checklist_result(organization_id, checklist_id, template_item_id, text, position, result)
		 values(?, ?, 900002, 'Sticker', 0, 'nok')`,
		[org, book],
	);
	await rows(
		`insert into component(organization_id, equipment_id, number, name, material_id, position)
		 select ?, ?, 'MISSING', 'Stale', id, 0 from material where organization_id = ? and stock > 0 limit 1`,
		[org, door, organizationId("north")],
	);
	const linked = () => as(shltr.engineer, () => data(getSuggestedMaterials, single));
	expect(await linked()).toEqual([{ id: roller, serial: null }]);
	expect(await withoutModule("shltr", "condition", linked)).toEqual([]);
});

test("the van breaks ties between repairs, another engineer's van doesn't count", async () => {
	const place = async (id: number, mine: boolean) => {
		const movement = await value<number>(
			"insert into stock_movement(organization_id,material_id,quantity,kind) values(?,?,2,'transfer') returning id",
			[org, id],
		);
		await rows(
			`insert into stock_movement_location(organization_id, movement_id, location_id)
			 select ?, ?, id from stock_location where organization_id = ? and engineer_id ${mine ? "=" : "<>"}
			 (select engineer_id from "order" where id = ?) limit 1`,
			[org, movement, org, job],
		);
	};
	await place(roller, true);
	expect(await withoutModule("shltr", "condition", suggestions)).toEqual([
		{ id: roller, serial },
		{ id: kit, serial },
	]);
	await place(kit, false);
	expect(await suggestions()).toEqual([{ id: roller, serial }]);
	// Condition retains the now-stale link after the material is removed.
	await rows("delete from material where id = ?", [roller]);
	expect(await suggestions()).toEqual([]);
});
