/**
 * An order about several units, as North's planner makes it: the list shows its first unit and
 * how many more and finds it by any of them, each unit's service history has it at its share of
 * the cost. The server side of `src/tests/e2e/orders.units.test.ts`, which keeps the form, the
 * order's page and the log. That the engineer it's planned for gets all its units and their sites
 * is the work record's (`work-record.spec.ts`).
 */
import { beforeAll, describe, expect, test } from "vite-plus/test";

import { getServiceHistory } from "#lib/equipment/detail/service-history.remote.ts";
import { unitShare } from "#lib/equipment/detail/service-history.ts";
import { getOrders } from "#lib/orders/list/order-list.remote.ts";
import { ordersList } from "#lib/orders/list/orders-list.ts";
import { createOrder } from "#lib/orders/order.remote.ts";
import {
	as,
	data,
	north,
	organizationId,
	rows,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";

const northId = organizationId("north");

type Query = Parameters<typeof getOrders>[0];
const listed = (changes: Partial<Query>) =>
	as(north.member, () =>
		data(getOrders, {
			q: "",
			filters: {},
			sort: [{ id: "createdAt", desc: true }],
			group: null,
			pageIndex: 0,
			pageSize: ordersList.pageSize,
			...changes,
		} as Query),
	);

interface Unit {
	id: number;
	serial: string;
}

/** Three units of North's customer with the most, in the order they're put on the order. */
let units: Unit[];
let number: string;

beforeAll(async () => {
	const owner = await value<number>(
		`select c.id from customer c where c.organization_id = ?
		 order by (select count(*) from equipment e where e.customer_id = c.id) desc, c.id limit 1`,
		[northId],
	);
	units = await rows<Unit>(
		`select e.id, e.serial_number as serial from equipment e
		 where e.customer_id = ? order by e.id limit 3`,
		[owner],
	);
	expect(units).toHaveLength(3);
	const created = await as(north.member, () =>
		submit(createOrder, {
			customerId: String(owner),
			equipmentIds: units.map((unit) => String(unit.id)),
			engineerId: "",
			type: "inspection",
			status: "quote",
			priority: "normal",
			customerReference: "buyer-82348",
			purchaseNumber: "office-23819",
			description: "Yearly inspection of the doors (test order)",
			scheduledFor: "",
			scheduledTime: "",
			laborHours: 2,
		}),
	);
	expect(created).toMatchObject({
		status: 303,
		location: expect.stringMatching(/^\/orders\/ORD-/),
	});
	number = created.location!.split("/").pop()!;
});

describe("an order about several units", () => {
	test("finds both references and saves the first unit’s site", async () => {
		for (const q of ["BUYER-82348", "office-23819"])
			expect((await listed({ q })).rows.map((row) => row.number)).toEqual([number]);
		expect(
			await value(
				'select s.site_id from order_site s join "order" o on o.id=s.order_id where o.organization_id=? and o.number=?',
				[northId, number],
			),
		).toBe(await value("select site_id from equipment where id=?", [units[0].id]));
	});
	test("is listed with its first unit and how many it has", async () => {
		const { rows: found } = await listed({ q: number });
		expect(found).toHaveLength(1);
		expect(found[0].equipment?.id).toBe(units[0].id);
		expect(found[0].unitCount).toBe(3);
	});

	test("is found by any of its units, in the search and the equipment filter", async () => {
		const second = units[1];
		expect((await listed({ q: second.serial })).rows.map((row) => row.number)).toContain(number);
		const withUnit = Number(
			await value(
				`select count(*) from order_unit u join "order" o on o.id = u.order_id
				 where u.equipment_id = ? and o.organization_id = ?`,
				[second.id, northId],
			),
		);
		const filtered = await listed({ filters: { equipment: [second.serial] } });
		expect(filtered.rowCount).toBe(withUnit);
		// The newest, first.
		expect(filtered.rows[0].number).toBe(number);
	});

	test("is in each unit's service history, at the unit's share of its cost", async () => {
		for (const unit of units) {
			const { orders } = await as(north.member, () => data(getServiceHistory, unit.serial));
			const entry = orders.find((each) => each.number === number);
			expect(entry?.units).toBe(3);
			if (!entry) continue;
			expect(entry.cost.total).toBeGreaterThan(0);
			expect(unitShare(entry)).toBe(Math.round(entry.cost.total / 3));
		}
	});
});
