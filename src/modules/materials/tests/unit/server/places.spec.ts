/**
 * Stock per place, on the seeded demo database: moving some into a van, an engineer taking it from
 * there on a job, counting a place, and who may do what.
 */
import { expect, test } from "vite-plus/test";

import { countStock, relocateStock } from "#modules/materials/detail/stock.remote.ts";
import {
	getFieldMaterials,
	getMyPlaces,
	saveFieldMaterials,
} from "#modules/materials/engineer/field-materials.remote.ts";
import { getMaterial } from "#modules/materials/material.remote.ts";
import { getPlaceSettings, storePlace } from "#modules/materials/settings/places.remote.ts";
import { versionOf } from "#unit/lib/server/activity/version.test-support.ts";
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

const org = organizationId("north");
const erik = () =>
	value<number>(
		"select e.id from engineer e join user u on u.id = e.user_id where u.email = ? and e.organization_id = ?",
		[north.engineer.email, org],
	);
const place = async (name: string, engineerId: number | string = "") => {
	const saved = await as(north.owner, () =>
		submit(storePlace, { name, engineerId: String(engineerId), active: true }),
	);
	expect(saved).not.toHaveProperty("issues");
	return value<number>("select id from stock_location where organization_id = ? and name = ?", [
		org,
		name,
	]);
};
/** A material in pieces with `stock` in the warehouse. */
const part = async (sku: string, stock: number) => {
	const id = await value<number>(
		"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,?,?,'pcs',100,?) returning id",
		[org, sku, sku, stock],
	);
	await rows(
		"insert into stock_movement(organization_id,material_id,quantity,kind) values(?,?,?,'opening_balance')",
		[org, id, stock],
	);
	return id;
};
const stockOf = async (sku: string) => {
	const { material, places } = await as(north.member, () => data(getMaterial, sku));
	return {
		total: material.stock,
		warehouse: material.warehouse,
		...Object.fromEntries(places.map(({ name, stock }) => [name, stock])),
	};
};
const move = (id: number, from: number | "", to: number | "", quantity: number) =>
	as(north.member, () =>
		submit(relocateStock, { id: String(id), from: String(from), to: String(to), quantity }),
	);

test("an engineer takes from their own van what was moved into it, and puts it back", async () => {
	const van = await place("Erik's van", await erik());
	const colleague = await value<number>(
		"select id from engineer where organization_id = ? and id <> ? limit 1",
		[org, await erik()],
	);
	const other = await place("Someone's van", colleague);
	const id = await part("VAN-1", 10);
	await move(id, "", van, 4);
	expect(await stockOf("VAN-1")).toMatchObject({ total: 10, warehouse: 6, "Erik's van": 4 });

	const mine = await as(north.engineer, () => data(getMyPlaces, undefined));
	expect(mine.map(({ name }) => name)).toEqual(["Erik's van"]);
	expect(mine[0].stock).toEqual([{ materialId: id, quantity: 4 }]);

	const order = await value<number>(
		`insert into "order"(organization_id,number,customer_id,engineer_id,type,status,priority,description)
		 select ?,'VAN-ORDER',id,?,'repair','in_progress','normal','Test' from customer where organization_id = ? limit 1 returning id`,
		[org, await erik(), org],
	);
	const use = (quantity: number, locationId: number | "") =>
		as(north.engineer, () =>
			submit(saveFieldMaterials, {
				id: String(order),
				lines: [{ materialId: String(id), quantity, locationId: String(locationId) }],
			}),
		);
	await use(3, van);
	expect(await stockOf("VAN-1")).toMatchObject({ total: 7, warehouse: 6, "Erik's van": 1 });
	const { lines } = await as(north.engineer, () => data(getFieldMaterials, "VAN-ORDER"));
	expect(lines).toMatchObject([{ quantity: 3, locationId: van, place: "Erik's van" }]);

	// More than the van has is refused, though the warehouse has it; so is a colleague's van.
	expect(await use(5, van)).toMatchObject({
		issues: [{ message: "Only 4 pcs of VAN-1 in stock" }],
	});
	expect(await use(1, other)).toHaveProperty("issues");
	expect(await stockOf("VAN-1")).toMatchObject({ total: 7, warehouse: 6, "Erik's van": 1 });

	// A reassigned van can keep or return this line, never supply more via a split.
	const version = await versionOf(north.owner, "stock_location", van);
	await as(north.owner, () =>
		submit(storePlace, {
			version,
			id: String(van),
			name: "Erik's van",
			engineerId: String(colleague),
			active: true,
		}),
	);
	expect(await use(3, van)).not.toHaveProperty("issues");
	expect(await use(4, van)).toHaveProperty("issues");
	expect(
		await as(north.engineer, () =>
			submit(saveFieldMaterials, {
				id: String(order),
				lines: [2, 2].map((quantity) => ({
					materialId: String(id),
					quantity,
					locationId: String(van),
				})),
			}),
		),
	).toHaveProperty("issues");
	// From the warehouse after all: the van gets its own back.
	await use(3, "");
	expect(await stockOf("VAN-1")).toMatchObject({ total: 7, warehouse: 3, "Erik's van": 4 });
});

test("counts what's at a place, and never moves more than there is", async () => {
	const van = await place("Counted van");
	const id = await part("VAN-2", 5);
	await move(id, "", van, 2);
	await as(north.member, () =>
		submit(countStock, { id: String(id), locationId: String(van), counted: 1, note: "Lost" }),
	);
	expect(await stockOf("VAN-2")).toMatchObject({ total: 4, warehouse: 3, "Counted van": 1 });
	expect(await move(id, van, "", 2)).toHaveProperty("issues");
	expect(await move(id, van, van, 1)).toHaveProperty("issues");
	expect(await stockOf("VAN-2")).toMatchObject({ total: 4, warehouse: 3, "Counted van": 1 });
});

test("a place with stock stays in use, and names are unique", async () => {
	const van = await place("Full van");
	const id = await part("VAN-3", 5);
	await move(id, "", van, 2);
	const version = await versionOf(north.owner, "stock_location", van);
	const save = (input: Record<string, unknown>) =>
		as(north.owner, () => submit(storePlace, { version, engineerId: "", ...input }));
	expect(await save({ id: String(van), name: "Full van" })).toMatchObject({
		issues: [{ message: "Move its stock elsewhere first" }],
	});
	expect(await save({ name: "FULL VAN", active: true })).toHaveProperty("issues");
	await move(id, van, "", 2);
	expect(await save({ id: String(van), name: "Full van" })).not.toHaveProperty("issues");
	expect(await save({ id: String(van), name: "Reopened", active: true })).toMatchObject({
		status: 400,
		issues: [{ path: ["version"] }],
	});
	expect((await move(id, "", van, 1)).status).not.toBe(200);
});

test("only managers keep the places, only their own tenant's", async () => {
	const van = await place("North's van");
	expect((await as(north.member, () => call(getPlaceSettings, undefined))).status).toBe(403);
	const { places } = await as(south.owner, () => data(getPlaceSettings, undefined));
	expect(places.map(({ id }) => id)).not.toContain(van);
	const tampered = await as(south.owner, () =>
		submit(storePlace, { id: String(van), name: "Taken over", engineerId: "", active: true }),
	);
	expect(tampered.status).toBe(404);
	const theirs = await value<number>("select id from material where organization_id = ? limit 1", [
		organizationId("south"),
	]);
	const moved = await as(south.owner, () =>
		submit(relocateStock, { id: String(theirs), from: "", to: String(van), quantity: 1 }),
	);
	expect(moved.status).toBe(404);
	await withoutModule("north", "materials", async () =>
		expect((await as(north.owner, () => call(getPlaceSettings, undefined))).status).toBe(404),
	);
});
