import { test, expect } from "vite-plus/test";

import { deleteShopCategory } from "#modules/parts-shop/categories.remote.ts";
import { shopCategory } from "#modules/parts-shop/server/schema.ts";
import { as, shltr, organizationId, value, submit } from "#unit/lib/server/harness/index.ts";
import { checkRemoval } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("shltr");
test("only an unused shop category can be deleted and restored", () =>
	as(shltr.owner, async () => {
		const busy = await value<number>(
			"select category_id from shop_product where organization_id=? limit 1",
			[org],
		);
		expect(await submit(deleteShopCategory, { id: String(busy) })).toMatchObject({ status: 400 });
		expect(await value("select count(*) from deletion where organization_id=?", [org])).toBe(0);
		const id = await value<number>(
			"insert into shop_category(organization_id,name,position) values(?,'Undo',99) returning id",
			[org],
		);
		await checkRemoval(org, shopCategory, id, () => submit(deleteShopCategory, { id: String(id) }));
	}));
