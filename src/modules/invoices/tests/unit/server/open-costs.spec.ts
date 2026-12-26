/**
 * An order whose price isn't known yet (`OrderCost.open`, e.g. a part the office still has to
 * price) can't be billed, on the seeded database: it's offered with the reason, and refused.
 */
import { expect, test } from "vite-plus/test";

import { invoiceOrders } from "#modules/invoices/bulk.remote.ts";
import { updateAmounts } from "#modules/invoices/detail/draft.remote.ts";
import { issueInvoice } from "#modules/invoices/invoice-status.remote.ts";
import { createInvoice, getBillable } from "#modules/invoices/invoices.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";

const northId = organizationId("north");

interface Order {
	id: number;
	number: string;
	customerId: number;
}

/** The completed orders of the customer with the most of them that aren't on an invoice. */
async function billable() {
	const orders = await rows<Order>(
		`select id, number, customer_id as customerId from "order" o where organization_id = ?
		 and status = 'completed' and not exists (select 1 from invoice_line l
			join invoice i on i.id = l.invoice_id where l.order_id = o.id and i.status <> 'void')
		 order by id`,
		[northId],
	);
	return [...Map.groupBy(orders, (order) => order.customerId).values()].toSorted(
		(a, b) => b.length - a.length,
	)[0];
}
const addPart = (order: Order) =>
	value<number>(
		`insert into loose_part (organization_id, order_id, name, quantity, unit)
		 values (?, ?, 'Hinge bolt', 1, 'pcs') returning id`,
		[northId, order.id],
	);
const price = (part: number) => rows("update loose_part set unit_price = 400 where id = ?", [part]);
const invoice = (order: Order) =>
	as(north.member, () =>
		submit(createInvoice, {
			customerId: String(order.customerId),
			orderIds: [String(order.id)],
			items: [],
		}),
	);

test("an order with a part without a price isn't billed until it has one", async () => {
	const [order] = await billable();
	const part = (await addPart(order))!;
	const offered = async () =>
		(await as(north.member, () => data(getBillable, order.customerId))).orders.find(
			({ id }) => id === order.id,
		);

	expect(await offered()).toMatchObject({ open: "No price yet: Hinge bolt" });
	expect((await invoice(order)).issues).toMatchObject([
		{
			name: "orderIds",
			message: `Order ${order.number} can't be invoiced yet. No price yet: Hinge bolt`,
		},
	]);

	await price(part);
	expect(await offered()).toMatchObject({ open: null });
	expect(await invoice(order)).toMatchObject({ status: 303 });
});

test("a draft isn't issued while a part added to its order since has no price", async () => {
	const [order] = await billable();
	expect(await invoice(order)).toMatchObject({ status: 303 });
	const draft = await value<number>("select invoice_id from invoice_line where order_id = ?", [
		order.id,
	]);
	const part = (await addPart(order))!;
	const issue = () => as(north.member, () => submit(issueInvoice, { id: String(draft) }));
	const refused = await issue();
	expect(refused.status).toBe(400);
	expect(JSON.stringify(refused.issues)).toContain("No price yet: Hinge bolt");
	expect(await value(`select status from "order" where id = ?`, [order.id])).toBe("completed");

	// It counts once it has a price, and the draft's amounts are updated.
	await price(part);
	expect(await issue()).toMatchObject({
		status: 400,
		issues: [
			{
				message: `${order.number} costs something else now than on this invoice; update or keep the amounts first`,
			},
		],
	});
	await as(north.member, () => submit(updateAmounts, { id: String(draft) }));
	expect((await issue()).status).not.toBe(400);
	expect(await value(`select status from "order" where id = ?`, [order.id])).toBe("invoiced");
});

test("the list's Create invoice skips it with the reason, and bills the others", async () => {
	const [open, ready] = await billable();
	const part = (await addPart(open))!;
	const answer = await as(north.member, () => call(invoiceOrders, { ids: [open.id, ready.id] }));
	expect(answer).toMatchObject({
		status: 200,
		data: {
			done: 1,
			skipped: [
				{
					label: open.number,
					reason: `Order ${open.number} can't be invoiced yet. No price yet: Hinge bolt`,
				},
			],
		},
	});
	await price(part);
});
