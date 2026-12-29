/**
 * Materials and the orders, on the seeded demo database: the seed's stock is its ledger's sum,
 * and its orders' lines took their materials, except quotes' and cancelled ones'; an engineer's
 * materials on a job are logged as theirs; and a tenant with materials switched off prices its
 * orders by their labour, and its order form takes no materials, also when a tampered form sends
 * them. The server side of `materials.test.ts`, `materials.orders.test.ts`,
 * `materials.portal.test.ts` and `materials.tenancy.test.ts`, which keep the pages and forms.
 */
import { describe, expect, test } from "vite-plus/test";

import { getOrders } from "#lib/orders/list/order-list.remote.ts";
import { ordersList } from "#lib/orders/list/orders-list.ts";
import { createOrder, deleteOrder, getOrder, updateOrder } from "#lib/orders/order.remote.ts";
import { lineSnapshot } from "#modules/materials/line-snapshot.ts";
import { getOrderLines } from "#modules/materials/orders/order-lines.remote.ts";
import {
	getFieldMaterials,
	saveFieldMaterials,
} from "#modules/materials/portal/field-materials.remote.ts";
import { editForm, orderId } from "#unit/lib/orders/server/order-form.test-support.ts";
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

const [northId, southId] = [organizationId("north"), organizationId("south")];

/** The materials whose stock isn't the sum of their movements. */
const unbalancedStock = (organization: string) =>
	rows(
		`select sku, stock, movements from (
			select m.sku, m.stock, round(coalesce(sum(s.quantity), 0), 2) as movements
			from material m left join stock_movement s on s.material_id = m.id
			where m.organization_id = ? group by m.id
		) where round(stock, 2) <> movements`,
		[organization],
	);

/** How many stock movements an organization has. */
const movementCount = (organization: string) =>
	value<number>(`select count(*) from stock_movement where organization_id = ?`, [organization]);

describe("the seed", () => {
	test.each([
		["North", northId],
		["South", southId],
	])("gives %s's materials the stock their movements add up to", async (_, organization) => {
		expect(await unbalancedStock(organization)).toEqual([]);
	});

	test("took its orders' materials from stock, except quotes' and cancelled ones'", async () => {
		expect(
			await rows(
				`select o.number, entry.material_id, round(sum(entry.quantity), 2) as difference from (
					select l.order_id, l.material_id, l.quantity from order_line l
					join "order" o on o.id = l.order_id
					where l.organization_id = ? and o.status not in ('quote', 'cancelled')
					union all
					select order_id, material_id, quantity from stock_movement
					where organization_id = ? and order_id is not null
				) entry join "order" o on o.id = entry.order_id
				group by entry.order_id, entry.material_id having round(sum(entry.quantity), 2) <> 0`,
				[northId, northId],
			),
			"orders whose movements don't add up to their lines",
		).toEqual([]);
		expect(
			await value(
				`select count(*) from stock_movement where kind = 'consumption' and organization_id = ?`,
				[northId],
			),
		).toBeGreaterThan(1000);
	});
});

describe("the engineer portal", () => {
	test("logs the materials an engineer uses on a job against the order, by them", async () => {
		const [job] = await rows<{ id: number; number: string; user_id: string }>(
			`select o.id, o.number, e.user_id from "order" o join engineer e on e.id = o.engineer_id
			 join user u on u.id = e.user_id where u.email = ? and o.status = 'scheduled'
			 order by o.scheduled_for desc limit 1`,
			[north.engineer.email],
		);
		// Started (the portal's own command is core's).
		await value(`update "order" set status = 'in_progress' where id = ?`, [job.id]);
		const lines = await rows<{ material_id: number; quantity: number }>(
			`select material_id, quantity from order_line where order_id = ? order by id`,
			[job.id],
		);
		const part = await value<number>(
			`select id from material where organization_id = ? and unit = 'pcs' and stock >= 3
			 and id not in (select material_id from order_line where order_id = ?) order by id limit 1`,
			[northId, job.id],
		);
		const answer = await as(north.engineer, () =>
			submit(saveFieldMaterials, {
				id: String(job.id),
				lines: [
					...lines.map((line) => ({
						materialId: String(line.material_id),
						quantity: line.quantity,
					})),
					{ materialId: String(part), quantity: 2 },
				],
			}),
		);
		expect(answer).toMatchObject({ status: 200 });
		const [entry] = await rows<{ user_id: string; action: string; changes: string }>(
			`select user_id, action, changes from activity where organization_id = ?
			 and subject_type = 'order_line' and parent_type = 'order' and parent_id = ?
			 order by id desc limit 1`,
			[northId, String(job.id)],
		);
		expect(entry).toMatchObject({ user_id: job.user_id, action: "created" });
		expect(JSON.parse(entry.changes)).toEqual({ quantity: [null, 2] });
		expect(await unbalancedStock(northId)).toEqual([]);
	});

	test("saving an explicit new total deducts only the difference and a stale line set never overwrites newer work", async () => {
		const [job] = await rows<{ id: number; number: string }>(
			`select o.id, o.number from "order" o join engineer e on e.id = o.engineer_id
			 join user u on u.id = e.user_id where u.email = ? and o.status = 'in_progress' limit 1`,
			[north.engineer.email],
		);
		const [roller, seal] = await rows<{ id: number }>(
			`select id from material where organization_id = ? and unit = 'pcs' and stock >= 10 order by stock desc limit 2`,
			[northId],
		);
		const read = async () =>
			(await as(north.engineer, () => data(getFieldMaterials, job.number))).lines;
		const save = (baseline: string, lines: object[]) =>
			as(north.engineer, () => submit(saveFieldMaterials, { id: String(job.id), baseline, lines }));
		const rollers = { materialId: String(roller.id), quantity: 2 };
		expect((await save(lineSnapshot(await read()), [rollers])).status).toBe(200);
		const initial = await read();
		const two = { ...rollers, id: String(initial[0].id) };
		const four = { ...two, quantity: 4 };
		const before = lineSnapshot(initial);
		const count = await movementCount(northId);
		const stock = () => value<number>(`select stock from material where id = ?`, [roller.id]);
		const onHand = await stock();

		expect((await save(before, [two])).status).toBe(200);
		expect((await save(before, [two])).status).toBe(200);
		expect(await movementCount(northId)).toBe(count);
		expect((await save(before, [four])).status).toBe(200);
		expect(await stock()).toBe(onHand - 2);
		expect(await movementCount(northId)).toBe(count + 1);
		expect(await read()).toEqual([{ ...initial[0], quantity: 4 }]);
		expect((await save(before, [four])).status).toBe(400);
		const latest = lineSnapshot(await read());
		expect((await save(latest, [four, { materialId: String(seal.id), quantity: 1 }])).status).toBe(
			200,
		);
		const withSeal = await read();
		expect(await save(latest, [two])).toMatchObject({
			status: 400,
			issues: [{ name: "baseline", message: expect.stringMatching(/Materials changed/) }],
		});
		expect(await read()).toEqual(withSeal);
		expect(await stock()).toBe(onHand - 2);
		expect(await movementCount(northId)).toBe(count + 2);
		expect(await unbalancedStock(northId)).toEqual([]);
	});

	test("saving a job unchanged keeps each line's own price, also of a material used twice", async () => {
		const job = await value<number>(
			`select o.id from "order" o join engineer e on e.id = o.engineer_id
			 join user u on u.id = e.user_id where u.email = ? and o.status = 'in_progress' limit 1`,
			[north.engineer.email],
		);
		const number = await value<string>(`select number from "order" where id = ?`, [job]);
		const add = (part: number, quantity: number) => ({ materialId: String(part), quantity });
		const save = (lines: object[]) =>
			as(north.engineer, () => submit(saveFieldMaterials, { id: String(job), lines }));
		const part = await value<number>(
			`select id from material where organization_id = ? and unit = 'pcs' and stock >= 5
			 order by stock desc limit 1`,
			[northId],
		);
		expect((await save([add(part, 1), add(part, 1)])).status).toBe(200);
		await rows(
			`update order_line set unit_price = case id when (select min(id) from order_line
			 where order_id = ?1) then 1000 else 2000 end where order_id = ?1`,
			[job],
		);
		const stored = () =>
			rows(`select id, quantity, unit_price from order_line where order_id = ? order by id`, [job]);
		const before = await stored();
		const shown = async () =>
			(await as(north.engineer, () => data(getFieldMaterials, number))).lines;
		const read = async () =>
			(await shown()).map((line) => ({
				id: String(line.id),
				...add(line.materialId, line.quantity),
			}));
		const readWithoutIds = async () =>
			(await shown()).map((line) => add(line.materialId, line.quantity));
		// As the form sends them, and as an app that doesn't know their ids does.
		expect((await save(await read())).status).toBe(200);
		expect(await stored()).toEqual(before);
		expect((await save(await readWithoutIds())).status).toBe(200);
		expect(await stored()).toEqual(before);
		// Without ids, which of the two is gone can't be told.
		const [only] = await readWithoutIds();
		expect(await save([only])).toMatchObject({
			status: 400,
			issues: [{ message: expect.stringMatching(/different prices/) }],
		});
		expect(await stored()).toEqual(before);
		// The same quantities at each other's prices: logged, though no quantity changed.
		const [one, two] = await read();
		expect((await save([one, { ...two, quantity: 2 }])).status).toBe(200);
		expect((await save([two, { ...one, quantity: 2 }])).status).toBe(200);
		const swapped = await stored();
		expect(swapped).toMatchObject([
			{ quantity: 1, unit_price: 2000 },
			{ quantity: 2, unit_price: 1000 },
		]);
		const changes = await value<string>(
			`select changes from activity where organization_id = ? and subject_type = 'order_line'
			 and parent_id = ? order by id desc limit 1`,
			[northId, String(job)],
		);
		expect(JSON.parse(changes)).toMatchObject({
			lines: [
				[
					{ quantity: 1, unitPrice: 1000 },
					{ quantity: 2, unitPrice: 2000 },
				],
				[
					{ quantity: 1, unitPrice: 2000 },
					{ quantity: 2, unitPrice: 1000 },
				],
			],
		});
		// Without the first, the other keeps its price; one sent along is ignored.
		const [, second] = await read();
		expect((await save([{ ...second, unitPrice: 1 }])).status).toBe(200);
		expect(await stored()).toEqual([swapped[1]]);
	});

	test("an order that isn't theirs is the portal's 404, naming the order", async () => {
		// South's, by a number none of Erik's orders has (numbers repeat across tenants).
		const number = await value<string>(
			`select o.number from "order" o where o.organization_id = ? and not exists
			 (select 1 from "order" s join engineer e on e.id = s.engineer_id
			  join user u on u.id = e.user_id where u.email = ? and s.number = o.number) limit 1`,
			[southId, north.engineer.email],
		);
		expect(await as(north.engineer, () => call(getFieldMaterials, number))).toMatchObject({
			status: 404,
			message: `Order ${number} not found`,
		});
	});
});

describe("South, with materials switched off", () => {
	/** One of South's completed orders with material lines, with its labour and materials. */
	const pricedOrder = async () =>
		(
			await rows<{ number: string; labor: number; materials: number }>(
				`select o.number, round(o.labor_hours * e.hourly_rate) as labor,
					(select sum(round(round(l.quantity * 100) * l.unit_price / 100)) from order_line l where l.order_id = o.id)
					as materials
				 from "order" o join engineer e on e.id = o.engineer_id
				 where o.organization_id = ? and o.status = 'completed'
				 and exists (select 1 from order_line l where l.order_id = o.id)
				 order by o.id limit 1`,
				[southId],
			)
		)[0];

	test("prices an order by its labour, on its page and in the list; with materials on, by both", async () => {
		const order = await pricedOrder();
		const query = {
			q: order.number,
			filters: {},
			sort: [{ id: "createdAt", desc: true }],
			group: null,
			pageIndex: 0,
			pageSize: ordersList.pageSize,
		} as Parameters<typeof getOrders>[0];
		const priced = () =>
			as(south.owner, async () => ({
				page: (await data(getOrder, order.number)).totals,
				listed: (await data(getOrders, query)).rows.map((row) => row.total),
			}));

		const off = await withoutModule("south", "materials", priced);
		expect(off.page).toMatchObject({ labor: order.labor, costs: [], total: order.labor });
		expect(off.listed).toEqual([order.labor]);

		const on = await priced();
		expect(on.page.total).toBe(order.labor + order.materials);
		expect(on.listed).toEqual([order.labor + order.materials]);
	});

	test("refuses an order form with materials, as a tampered one sends them, and stores nothing", async () => {
		const description = "Without materials (materials spec)";
		const [customerId, engineerId, materialId] = await Promise.all(
			[
				`select min(id) from customer where organization_id = ?`,
				`select min(id) from engineer where organization_id = ? and active = 1`,
				`select min(id) from material where organization_id = ?`,
			].map((sql) => value<number>(sql, [southId])),
		);
		const form = (lines: { materialId: string; quantity: number }[]) => ({
			customerId: String(customerId),
			equipmentIds: [],
			engineerId: String(engineerId),
			type: "repair",
			status: "scheduled",
			priority: "normal",
			description,
			scheduledFor: "",
			scheduledTime: "",
			laborHours: 2,
			modules: { materials: { lines } },
		});
		const movements = await movementCount(southId);
		const created = () =>
			rows<{ id: number; number: string }>(
				`select id, number from "order" where organization_id = ? and description = ?`,
				[southId, description],
			);

		await withoutModule("south", "materials", async () => {
			const refused = await as(south.owner, () =>
				submit(createOrder, form([{ materialId: String(materialId), quantity: 1 }])),
			);
			expect(refused.status).toBe(400);
			expect(refused.issues?.map((issue) => issue.message)).toContain(
				"Materials is switched off for this organization: reload the page and try again.",
			);
			expect(await created()).toEqual([]);

			// Without the part, it makes the order, with no lines and no stock moved.
			const { modules: _modules, ...plain } = form([]);
			const made = await as(south.owner, () => submit(createOrder, plain));
			expect(made.status).toBe(303);
			const [{ id, number }] = await created();
			expect(await value(`select count(*) from order_line where order_id = ?`, [id])).toBe(0);

			// Nor does cancelling or deleting it move any.
			const { modules: _parts, ...edit } = await editForm(south.owner, number, {
				status: "cancelled",
			});
			expect(await as(south.owner, () => submit(updateOrder, edit))).toMatchObject({
				status: 303,
			});
			expect(await as(south.owner, () => submit(deleteOrder, { id: String(id) }))).toMatchObject({
				status: 200,
				data: { location: "/orders" },
			});
			expect(await orderId(number, southId)).toBeUndefined();
		});
		expect(await movementCount(southId)).toBe(movements);
		expect(await unbalancedStock(southId)).toEqual([]);
	});
});

describe("saving an order's form, whose lines are read apart from its version", () => {
	test.each(["before", "after"])(
		"doesn't overwrite lines someone changed just %s they were read",
		async (moment) => {
			const [mine, theirs] = [north.member, north.admin];
			const [order] = await rows<{ id: number; number: string }>(
				`select id, number from "order" o where organization_id = ? and status = 'scheduled'
				 and not exists (select 1 from order_request r where r.order_id = o.id)
				 order by id desc limit 1`,
				[northId],
			);
			const material = await value<number>(
				`select id from material where organization_id = ? and unit = 'm' and stock > 5 limit 1`,
				[northId],
			);
			const withMetres = (quantity: number) => ({
				modules: { materials: { lines: [{ materialId: String(material), quantity }] } },
			});
			const change = async (quantity: number) => {
				const changed = await editForm(theirs, order.number, withMetres(quantity));
				expect(await as(theirs, () => submit(updateOrder, changed))).toMatchObject({ status: 303 });
			};
			await change(1);

			const { order: read } = await as(mine, () => data(getOrder, order.number));
			if (moment === "before") await change(2);
			const lines = await as(mine, () => data(getOrderLines, order.id));
			if (moment === "after") await change(2);
			expect(lines.map((line) => line.quantity)).toEqual([moment === "before" ? 2 : 1]);

			const form = await editForm(mine, order.number, {
				version: String(read.version),
				...withMetres(lines[0].quantity),
			});
			expect(await as(mine, () => submit(updateOrder, form))).toMatchObject({
				status: 400,
				issues: [{ name: "version", message: expect.stringMatching(/Changed by.*order line/) }],
			});
			expect(
				await rows(`select material_id, quantity from order_line where order_id = ?`, [order.id]),
			).toEqual([{ material_id: material, quantity: 2 }]);
		},
	);
});
