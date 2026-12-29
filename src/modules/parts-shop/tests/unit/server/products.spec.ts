/**
 * The product dialog may only replace the checklist points it loaded and showed: a product keeps
 * the ones that weren't there to edit (Checklists is off, its read failed, or they belong to a
 * retired template). In SHLTR's office, on the products page's own data, sent as the dialog does.
 */
import { beforeAll, expect, test, vi } from "vite-plus/test";

import { getShopProducts, saveShopProduct } from "#modules/parts-shop/products.remote.ts";
import {
	as,
	data,
	organizationId,
	rows,
	shltr,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const office = shltr.owner;
const shltrId = organizationId("shltr");
let sku: string;

beforeAll(async () => {
	// A product with two points at least.
	sku = await value<string>(
		`select m.sku from shop_product p join material m on m.id = p.material_id
		 join shop_product_checkpoint c on c.product_id = p.id
		 where p.organization_id = ? group by p.id having count(*) >= 2 order by m.sku limit 1`,
		[shltrId],
	);
});

/** What the dialog of the product shows: its row, and those of its points it can offer. */
async function shown() {
	const page = await as(office, () => data(getShopProducts));
	const offered = new Set(page.checkpoints.map((point) => point.id));
	const row = page.materials.find((material) => material.sku === sku)!;
	return { ...row, points: row.product!.checkpointIds.filter((id) => offered.has(id)) };
}

/** Saves the dialog that `row` opened, with `changes`. */
const save = ({ product, ...row }: Awaited<ReturnType<typeof shown>>, changes: object) =>
	as(office, () =>
		submit(saveShopProduct, {
			materialId: String(row.materialId),
			version: String(row.version),
			inShop: true,
			categoryId: String(product!.categoryId),
			description: product!.description ?? "",
			unit: product!.unit,
			popular: product!.popular,
			creditEligible: product!.creditEligible,
			onRequest: product!.onRequest,
			checkpointIds: row.points.map(String),
			shownCheckpointIds: row.points.join(","),
			...changes,
		}),
	);

/** The product's points, as stored. */
const stored = async () =>
	(
		await rows<{ template_item_id: number }>(
			`select c.template_item_id from shop_product_checkpoint c
			 join shop_product p on p.id = c.product_id join material m on m.id = p.material_id
			 where p.organization_id = ? and m.sku = ? order by 1`,
			[shltrId, sku],
		)
	).map((row) => row.template_item_id);

/** Runs `work` while Checklists can't read its templates' points. */
async function failing<T>(work: () => Promise<T>) {
	const logged = vi.spyOn(console, "error").mockImplementation(() => {});
	await rows(`alter table checklist_template_item rename column "text" to "gone"`);
	try {
		return await work();
	} finally {
		await rows(`alter table checklist_template_item rename column "gone" to "text"`);
		expect(logged).toHaveBeenCalled();
		logged.mockRestore();
	}
}

test("its points are kept while Checklists is off", async () => {
	const before = await stored();
	expect(before.length).toBeGreaterThan(1);
	await withoutModule("shltr", "checklists", async () => {
		const row = await shown();
		expect(row.points).toEqual([]);
		expect((await save(row, { description: "Uit" })).status).toBe(200);
	});
	expect(await stored()).toEqual(before);
	expect((await shown()).product!.description).toBe("Uit");
});

test("points that can't be read, while it's opened or saved, are kept", async () => {
	const before = await stored();
	const row = await failing(shown);
	expect(row.points).toEqual([]);
	expect((await save(row, { description: "Niet geladen" })).status).toBe(200);
	expect(await stored()).toEqual(before);

	const loaded = await shown();
	expect(loaded.points).toHaveLength(before.length);
	expect((await failing(() => save(loaded, { description: "Later" }))).status).toBe(200);
	expect(await stored()).toEqual(before);
});

test("points of a retired template are kept, and those shown can be taken off", async () => {
	const before = await stored();
	const row = await shown();
	// Off: one that was shown.
	const [first, ...rest] = row.points;
	expect((await save(row, { checkpointIds: rest.map(String) })).status).toBe(200);
	expect(await stored()).toEqual(before.filter((id) => id !== first));

	const kept = await stored();
	await rows(
		`update checklist_template set archived = 1 where id in
		 (select template_id from checklist_template_item where id = ?)`,
		[kept[0]],
	);
	const retired = await shown();
	expect(retired.points).not.toContain(kept[0]);
	expect((await save(retired, { description: "Met een oud sjabloon" })).status).toBe(200);
	expect(await stored()).toEqual(kept);
});
