/**
 * An order whose price isn't known yet (`OrderCost.open`, e.g. a part the office still has to
 * price) can't be billed, on the seeded database: it's offered with the reason, and refused.
 */
import { expect, test } from "vite-plus/test";

import { createInvoice, getBillable } from "#modules/invoices/invoices.remote.ts";
import {
	as,
	data,
	north,
	organizationId,
	rows,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";

test("an order with a part without a price isn't billed until it has one", async () => {
	const northId = organizationId("north");
	const [order] = await rows<{ id: number; number: string; customerId: number }>(
		`select id, number, customer_id as customerId from "order" o where organization_id = ?
		 and status = 'completed' and not exists (select 1 from invoice_line l
			join invoice i on i.id = l.invoice_id where l.order_id = o.id and i.status <> 'void')
		 order by id limit 1`,
		[northId],
	);
	const part = await value<number>(
		`insert into loose_part (organization_id, order_id, name, quantity, unit)
		 values (?, ?, 'Hinge bolt', 1, 'pcs') returning id`,
		[northId, order.id],
	);
	const offered = async () =>
		(await as(north.member, () => data(getBillable, order.customerId))).orders.find(
			({ id }) => id === order.id,
		);
	const invoice = () =>
		as(north.member, () =>
			submit(createInvoice, {
				customerId: String(order.customerId),
				orderIds: [String(order.id)],
				items: [],
			}),
		);

	expect(await offered()).toMatchObject({ open: "No price yet: Hinge bolt" });
	expect((await invoice()).issues).toMatchObject([
		{
			name: "orderIds",
			message: `Order ${order.number} can't be invoiced yet. No price yet: Hinge bolt`,
		},
	]);

	await rows("update loose_part set unit_price = 400 where id = ?", [part]);
	expect(await offered()).toMatchObject({ open: null });
	expect(await invoice()).toMatchObject({ status: 303 });
});
