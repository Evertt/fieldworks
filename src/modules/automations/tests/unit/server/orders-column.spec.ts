/**
 * The tenant's own status in the orders list, on the seeded database: what the column shows, how it
 * sorts and filters, and the options of its filter; nothing of it for a tenant without the module,
 * and none of another tenant's statuses.
 */
import { beforeAll, expect, test } from "vite-plus/test";

import { getOrderModuleOptions, getOrders } from "#lib/orders/list/order-list.remote.ts";
import { ordersList } from "#lib/orders/list/orders-list.ts";
import { giveOrderStatus } from "#modules/automations/progress/progress.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	shltr,
	submit,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const column = "automations.status";
const northId = organizationId("north");

const statuses = (organization: string) =>
	rows<{ id: number; name: string; tone: string }>(
		`select id, name, tone from progress_status where organization_id = ? order by position`,
		[organization],
	);

type Query = Parameters<typeof getOrders>[0];
const query = (filters: Record<string, unknown[]> = {}, sort: object[] = []) =>
	({
		q: "",
		filters,
		sort,
		group: null,
		pageIndex: 0,
		pageSize: ordersList.pageSize,
	}) as unknown as Query;

const listed = async (filters?: Record<string, unknown[]>, sort?: object[]) =>
	(await as(north.member, () => data(getOrders, query(filters, sort)))).rows;

/** The orders that have an own status now, with the last each got. */
const current = () =>
	rows<{ number: string; statusId: number; position: number }>(
		`select o.number, p.status_id as statusId, s.position from order_progress p
		 join "order" o on o.id = p.order_id join progress_status s on s.id = p.status_id
		 where p.organization_id = ? and p.id = (select max(id) from order_progress where order_id = o.id)`,
		[northId],
	);

beforeAll(async () => {
	// One that had another status first.
	const [order] = await rows<{ id: number }>(
		`select order_id as id from order_progress where organization_id = ? order by id limit 1`,
		[northId],
	);
	const last = (await statuses(northId)).at(-1)!;
	const given = await as(north.member, () =>
		submit(giveOrderStatus, { orderId: String(order.id), statusId: String(last.id), note: "" }),
	);
	expect(given.status).toBe(200);
});

test("shows the last status an order got", async () => {
	const named = new Map(
		(await statuses(northId)).map(({ id, name, tone }) => [id, { name, tone }]),
	);
	const expected = new Map((await current()).map((row) => [row.number, named.get(row.statusId)]));
	expect(expected.size).toBeGreaterThan(1);
	const shown = await listed({ [column]: [...named.keys()] });
	expect(new Map(shown.map((row) => [row.number, row.moduleValues[column]]))).toEqual(expected);
});

test("filters by a status, or by none", async () => {
	const [{ number, statusId }] = await current();
	const found = await listed({ [column]: [statusId] });
	expect(found.map((row) => row.number)).toContain(number);
	expect(found.map((row) => row.number).toSorted()).toEqual(
		(await current())
			.filter((row) => row.statusId === statusId)
			.map((row) => row.number)
			.toSorted(),
	);
	const without = await listed({ [column]: [null] });
	expect(without.length).toBeGreaterThan(0);
	expect(without.every((row) => row.moduleValues[column] === null)).toBe(true);
});

test("sorts in the tenant's order of its statuses, the orders without one last", async () => {
	const positions = (await current()).map((row) => row.position).toSorted((a, b) => a - b);
	const named = await statuses(northId);
	const shown = (await listed({}, [{ id: column, desc: false }])).map((row) => {
		const status = row.moduleValues[column] as { name: string } | null;
		return status && named.findIndex(({ name }) => name === status.name);
	});
	expect(shown.slice(0, positions.length)).toEqual(positions);
	expect(shown.slice(positions.length).every((position) => position === null)).toBe(true);
});

test("its filter offers the tenant's statuses, each with how many orders have it", async () => {
	const input = { column, where: { q: "", filters: {} }, search: "", selected: [] };
	const [offered, now] = await Promise.all([
		as(north.member, () => data(getOrderModuleOptions, input)),
		current(),
	]);
	expect(new Map(offered.options.map(({ value, count }) => [Number(value), count]))).toEqual(
		new Map(
			(await statuses(northId)).map(({ id }) => [
				id,
				now.filter((row) => row.statusId === id).length,
			]),
		),
	);
	expect(offered.none).toBeGreaterThan(0);

	// SHLTR is offered its own, and neither names nor finds one of North's.
	const [theirs] = await statuses(northId);
	const others = await as(shltr.owner, () =>
		data(getOrderModuleOptions, { ...input, selected: [String(theirs.id)] }),
	);
	expect(others.selected).toEqual([]);
	expect(others.options.map(({ value }) => Number(value)).toSorted((a, b) => a - b)).toEqual(
		(await statuses(organizationId("shltr"))).map(({ id }) => id).toSorted((a, b) => a - b),
	);
	const found = await as(shltr.owner, () => data(getOrders, query({ [column]: [theirs.id] })));
	expect(found.rows).toEqual([]);
});

test("a tenant without the module has neither the column nor its filter", async () => {
	await withoutModule("north", "automations", async () => {
		const [plain] = await listed();
		expect(plain.moduleValues).not.toHaveProperty([column]);
		const filtered = await as(north.member, () => call(getOrders, query({ [column]: [1] })));
		expect(filtered).toMatchObject({ status: 400 });
		const input = { column, where: { q: "", filters: {} }, search: "", selected: [] };
		const options = await as(north.member, () => call(getOrderModuleOptions, input));
		expect(options).toMatchObject({ status: 400 });
	});
});
