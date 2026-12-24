import { expect, test } from "vite-plus/test";

import { operations } from "#lib/server/undo/operations.ts";
import { restoreDeletion } from "#lib/server/undo/restore.ts";
import { undoToken } from "#lib/server/undo/undo.ts";
import { bulkDeleteMaterials } from "#modules/materials/list/material-list.remote.ts";
import { deleteMaterial } from "#modules/materials/material.remote.ts";
import { removeMaterial } from "#modules/materials/server/materials.ts";
import { material } from "#modules/materials/server/schema.ts";
import {
	as,
	north,
	organizationId,
	value,
	rows,
	submit,
	call,
} from "#unit/lib/server/harness/index.ts";
import { checkRemoval, keptOf } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
test("material with stock history, shop product and checklist points, also in bulk", () =>
	as(north.owner, async () => {
		const id = await value<number>(
			"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,'UNDO','Lamp','pcs',100,1) returning id",
			[org],
		);
		const movement = await value<number>(
			"insert into stock_movement(organization_id,material_id,quantity,kind) values(?,?,1,'receipt') returning id",
			[org, id],
		);
		const van = await value<number>(
			"insert into stock_location(organization_id,name) values(?,'Undo') returning id",
			[org],
		);
		await rows(
			"insert into stock_movement_location(organization_id,movement_id,location_id) values(?,?,?)",
			[org, movement, van],
		);
		const supplier = await value<number>(
			"insert into supplier(organization_id,name) values(?,'Undo') returning id",
			[org],
		);
		await rows(
			"insert into material_supplier(organization_id,material_id,supplier_id,unit_cost) values(?,?,?,50)",
			[org, id, supplier],
		);
		const category = await value<number>(
			"insert into shop_category(organization_id,name,position) values(?,'Undo',99) returning id",
			[org],
		);
		const product = await value<number>(
			"insert into shop_product(organization_id,material_id,category_id,unit) values(?,?,?,'pcs') returning id",
			[org, id, category],
		);
		await rows(
			"insert into shop_product_checkpoint(organization_id,product_id,template_item_id) values(?,?,1)",
			[org, product],
		);
		await checkRemoval(org, material, id, () => submit(deleteMaterial, { id: String(id) }));
		await checkRemoval(org, material, id, () => call(bulkDeleteMaterials, { ids: [id] }));
	}));

test("a material whose name is taken doesn't come back, nor by Undo", () =>
	as(north.owner, async () => {
		const add = (sku: string, name: string) =>
			value<number>(
				"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,?,?,'pcs',100,0) returning id",
				[org, sku, name],
			);
		const id = await add("FIRST", "Restored hinge");
		const { undo } = await removeMaterial(id);
		const taker = await add("SECOND", "restored HINGE");
		const taken = m.materials_name_taken({ sku: "SECOND" });
		const kept = await keptOf("material", id);
		await expect(restoreDeletion(kept, operations())).rejects.toThrow(taken);
		await expect(undoToken(undo!.token, operations())).rejects.toThrow(taken);
		await rows("update material set name='Another' where id=?", [taker]);
		expect(await restoreDeletion(kept, operations())).toMatchObject({
			subject: { label: "FIRST" },
		});
	}));
