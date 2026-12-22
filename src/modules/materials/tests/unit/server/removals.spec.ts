import { test } from "vite-plus/test";

import { bulkDeleteMaterials } from "#modules/materials/list/material-list.remote.ts";
import { deleteMaterial } from "#modules/materials/material.remote.ts";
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
import { checkRemoval } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
test("material with stock history, shop product and checklist points, also in bulk", () =>
	as(north.owner, async () => {
		const id = await value<number>(
			"insert into material(organization_id,sku,name,unit,unit_price,stock) values(?,'UNDO','Lamp','pcs',100,1) returning id",
			[org],
		);
		await rows(
			"insert into stock_movement(organization_id,material_id,quantity,kind) values(?,?,1,'receipt')",
			[org, id],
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
