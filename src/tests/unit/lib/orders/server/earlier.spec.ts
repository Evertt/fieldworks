/**
 * What was done before for a customer, as an engineer who works for them now reads it, on the
 * seeded database: a colleague's done orders too, with the notes and materials but no prices, times
 * or signatures; nobody else's customers, and nothing of another tenant's.
 */
import { beforeAll, describe, expect, test } from "vite-plus/test";

import { colleagueWork, readWorkRecord } from "#lib/orders/server/index.ts";
import {
	getEarlierOrder,
	getEarlierOrders,
} from "#routes/(mobile)/(engineer)/my/earlier.remote.ts";
import { getMyOrder } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	south,
	value,
} from "#unit/lib/server/harness/index.ts";

const northId = organizationId("north");

interface Order {
	id: number;
	number: string;
	customerId: number;
}

/** Erik's id, an open order of his, and a colleague's done order for the same customer. */
let erik: number;
let job: Order;
let theirs: Order;

const list = (number: string, before?: number) =>
	as(north.engineer, () => data(getEarlierOrders, { number, before }));

const doneFor = (customerId: number, except: number) =>
	rows<{ number: string }>(
		`select number from "order" where organization_id = ? and customer_id = ? and id <> ?
		 and status in ('completed', 'invoiced')
		 order by coalesce(completed_at, created_at) desc, id desc`,
		[northId, customerId, except],
	).then((found) => found.map((row) => row.number));

beforeAll(async () => {
	erik = (await value<number>(
		`select e.id from engineer e join user u on u.id = e.user_id
		 where u.email = ? and e.organization_id = ?`,
		[north.engineer.email, northId],
	))!;
	[job] = await rows<Order>(
		`select o.id, o.number, o.customer_id as customerId from "order" o
		 where o.engineer_id = ? and o.status in ('scheduled', 'in_progress') and exists (
			select 1 from "order" d where d.customer_id = o.customer_id and d.engineer_id <> o.engineer_id
			and d.status in ('completed', 'invoiced')
			and not exists (select 1 from order_colleague c where c.order_id = d.id)
			and exists (select 1 from order_line l where l.order_id = d.id))
		 order by o.id limit 1`,
		[erik],
	);
	expect(job).toBeDefined();
	[theirs] = await rows<Order>(
		`select d.id, d.number, d.customer_id as customerId from "order" d
		 where d.customer_id = ? and d.engineer_id <> ? and d.status in ('completed', 'invoiced')
		 and not exists (select 1 from order_colleague c where c.order_id = d.id)
		 and exists (select 1 from order_line l where l.order_id = d.id) limit 1`,
		[job.customerId, erik],
	);
	await rows(
		"insert into order_work (organization_id,order_id,text) values (?,?,'Adjusted the valve')",
		[northId, theirs.id],
	);
	await rows(
		`insert into order_note (organization_id, order_id, text) values (?, ?, 'The valve sticks')`,
		[northId, theirs.id],
	);
});

describe("an engineer with an order for the customer", () => {
	test("sees all of the customer's done orders, the last done first, and no open ones", async () => {
		const expected = await doneFor(job.customerId, job.id);
		const { orders, older } = await list(job.number);
		expect(orders.map((order) => order.number)).toEqual(expected.slice(0, 20));
		expect(older).toBe(expected.length > 20 ? orders.at(-1)!.id : null);
		expect(orders.map((order) => order.number)).toContain(theirs.number);
	});

	test("pages through more of them than fit, each once", async () => {
		await rows(
			`insert into "order" (organization_id, number, customer_id, type, status, priority, description,
			 labor_hours, completed_at, created_at)
			 with recursive n(i) as (select 1 union all select i + 1 from n where i < 25)
			 select organization_id, 'EARLIER-' || i, customer_id, type, 'completed', priority, description,
			 0, case when i % 2 then 1600000000 end, 1600000000 from "order", n where id = ?`,
			[theirs.id],
		);
		const seen: string[] = [];
		let before: number | undefined;
		do {
			const { orders, older } = await list(job.number, before);
			seen.push(...orders.map((order) => order.number));
			before = older ?? undefined;
		} while (before);
		expect(seen).toEqual(await doneFor(job.customerId, job.id));
	});

	test("reads a colleague's order with its notes and materials, without prices or signatures", async () => {
		const found = await as(north.engineer, () =>
			data(getEarlierOrder, { number: job.number, earlier: theirs.number }),
		);
		expect(found.order.number).toBe(theirs.number);
		expect(found.workPerformed).toBe("Adjusted the valve");
		expect(found.workers.length).toBeGreaterThan(0);
		expect(found.notes.map((note) => note.text)).toContain("The valve sticks");
		const [material] = await rows<{ name: string }>(
			`select m.name from order_line l join material m on m.id = l.material_id where l.order_id = ?`,
			[theirs.id],
		);
		expect(found.parts.flatMap((part) => part.lines.map((line) => line.text)).join()).toContain(
			material.name,
		);
		// Not even read, for a caller that would pass the record on.
		const record = await as(north.engineer, async () =>
			readWorkRecord(await colleagueWork({ number: job.number }, theirs.number)),
		);
		expect(record).toHaveProperty("notes");
		for (const key of ["signoff", "unsigned", "time"]) expect(record).not.toHaveProperty(key);
		expect(JSON.stringify(found)).not.toMatch(/price|signature|laborHours|externalId/i);
		// It's no order of theirs: the page of their own work still refuses it.
		expect(await as(north.engineer, () => call(getMyOrder, theirs.number))).toMatchObject({
			status: 404,
		});
	});
});

test("an order that isn't theirs opens no customer's earlier work", async () => {
	// A customer they have no order for.
	const [other] = await rows<Order>(
		`select o.id, o.number, o.customer_id as customerId from "order" o where o.organization_id = ?
		 and o.status in ('completed', 'invoiced') and not exists (select 1 from "order" m
			where m.customer_id = o.customer_id and (m.engineer_id = ? or exists (
				select 1 from order_colleague c where c.order_id = m.id and c.engineer_id = ?)))
		 limit 1`,
		[northId, erik, erik],
	);
	const asErik = <T>(work: () => Promise<T>) => as(north.engineer, work);
	expect(await asErik(() => call(getEarlierOrders, { number: other.number }))).toMatchObject({
		status: 404,
	});
	for (const number of [other.number, job.number]) {
		expect(
			await asErik(() => call(getEarlierOrder, { number, earlier: other.number })),
			number,
		).toMatchObject({ status: 404 });
	}
	// Nor one of the customer that isn't done, e.g. their own job.
	expect(
		await asErik(() => call(getEarlierOrder, { number: job.number, earlier: job.number })),
	).toMatchObject({ status: 404 });
});

test("an order of theirs that's done or cancelled opens nothing of the customer's", async () => {
	for (const status of ["completed", "cancelled"]) {
		await rows(`update "order" set status = ? where id = ?`, [status, job.id]);
		const asked = { number: job.number, earlier: theirs.number };
		expect((await list(job.number)).orders, status).toEqual([]);
		expect(await as(north.engineer, () => call(getEarlierOrder, asked)), status).toMatchObject({
			status: 404,
		});
	}
	await rows(`update "order" set status = 'in_progress' where id = ?`, [job.id]);
});

test("another tenant's engineer reaches none of it, nor does a customer", async () => {
	const asked = { number: job.number, earlier: theirs.number };
	expect(await as(south.engineer, () => call(getEarlierOrder, asked))).toMatchObject({
		status: 404,
	});
	expect(await as(north.customer, () => call(getEarlierOrder, asked))).not.toMatchObject({
		status: 200,
	});
});
