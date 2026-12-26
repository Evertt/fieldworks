/**
 * A draft whose order changes afterwards, on the seeded database: it keeps its amounts, says which
 * order costs something else now, can't be issued like that, and takes over the new amounts when
 * asked. An invoice imported from another system keeps the amounts agreed there.
 */
import { beforeEach, expect, test } from "vite-plus/test";

import { addLine, updateAmounts } from "#modules/invoices/detail/draft.remote.ts";
import { issueInvoice, voidInvoice } from "#modules/invoices/invoice-status.remote.ts";
import { createInvoice, getInvoice } from "#modules/invoices/invoices.remote.ts";
import {
	as,
	data,
	north,
	organizationId,
	rows,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";

import { activityAbout, invoiceOf, invoiceSnapshot, linesOf } from "./support.ts";

const northId = organizationId("north");

interface Order {
	id: number;
	number: string;
	customerId: number;
}
/** Two orders of one customer, on a draft with a typed-in line after them. */
let first: Order, second: Order;
let draft: { id: number; number: string };

const load = () => as(north.member, () => data(getInvoice, draft.number));
const update = () => as(north.member, () => submit(updateAmounts, { id: String(draft.id) }));
const issue = () => as(north.member, () => submit(issueInvoice, { id: String(draft.id) }));
/** A part of €4 used on the order, or one without a price yet. */
const addPart = (order: Order, price: number | null = 400) =>
	value<number>(
		`insert into loose_part (organization_id, order_id, name, quantity, unit, unit_price)
		 values (?, ?, 'Hinge bolt', 1, 'pcs', ?) returning id`,
		[northId, order.id, price],
	);
const sumOf = (lines: { amount: number }[]) => lines.reduce((sum, line) => sum + line.amount, 0);

beforeEach(async () => {
	const orders = await rows<Order>(
		`select id, number, customer_id as customerId from "order" o where organization_id = ?
		 and status = 'completed' and not exists (select 1 from invoice_line l
			join invoice i on i.id = l.invoice_id where l.order_id = o.id and i.status <> 'void')
		 and not exists (select 1 from contract c where c.customer_id = o.customer_id)
		 order by completed_at, number`,
		[northId],
	);
	[first, second] = [...Map.groupBy(orders, (order) => order.customerId).values()].find(
		(each) => each.length >= 2,
	)!;
	const made = await as(north.member, () =>
		submit(createInvoice, {
			customerId: String(first.customerId),
			orderIds: [String(first.id), String(second.id)],
			items: [],
		}),
	);
	draft = await invoiceOf(decodeURIComponent(made.location!.split("/").at(-1)!), northId);
	const added = await as(north.member, () =>
		submit(addLine, {
			kind: "invoice",
			id: String(draft.id),
			description: "Call-out",
			quantity: 1,
			unitPrice: 5,
		}),
	);
	expect(added).toMatchObject({ status: 200 });
	// The next test's draft bills the orders again.
	return async () => {
		await as(north.member, () => submit(voidInvoice, { id: String(draft.id) }));
	};
});

test("nothing is said, or updated, while its orders cost what it bills", async () => {
	expect((await load()).changed).toEqual([]);
	const before = await invoiceSnapshot(draft.id);
	expect(await update()).toMatchObject({ status: 200 });
	expect(await invoiceSnapshot(draft.id)).toEqual(before);
});

test("a changed order is shown, stops issuing, and is updated in its place, logged", async () => {
	const before = await linesOf(draft.id);
	const billed = sumOf(before.filter((line) => line.order_id === first.id));
	await addPart(first);

	expect((await load()).changed).toEqual([
		{ id: first.id, number: first.number, billed, total: billed + 400 },
	]);
	expect(await linesOf(draft.id)).toEqual(before);
	expect(await issue()).toMatchObject({
		status: 400,
		issues: [
			{
				message: `${first.number} changed since it was put on this invoice; update the amounts first`,
			},
		],
	});
	expect((await invoiceOf(draft.number, northId)).status).toBe("draft");

	expect(await update()).toMatchObject({ status: 200 });
	const after = await linesOf(draft.id);
	expect(after.map((line) => [line.order_id, line.description])).toEqual(
		before.map((line) => [line.order_id, line.description]),
	);
	expect(sumOf(after)).toBe(sumOf(before) + 400);
	expect(after.at(-1)).toMatchObject({ description: "Call-out", amount: 500 });
	expect((await load()).changed).toEqual([]);
	const entry = (await activityAbout("invoice", draft.id, northId)).at(-1)!;
	expect(entry.action).toBe("updated");
	expect(entry.note).toMatch(new RegExp(`^${first.number}: €.+ → €.+$`));

	expect(await issue()).toMatchObject({ status: 200 });
});

test("an order that got cheaper is shown too", async () => {
	const part = (await addPart(second))!;
	await update();
	await rows("delete from loose_part where id = ?", [part]);
	const [changed] = (await load()).changed;
	expect(changed).toMatchObject({ id: second.id });
	expect(changed.total).toBe(changed.billed - 400);
});

test("the amounts aren't updated while a part has no price", async () => {
	await addPart(first);
	const open = (await addPart(first, null))!;
	const before = await invoiceSnapshot(draft.id);
	const refused = await update();
	expect(refused.status).toBe(400);
	expect(JSON.stringify(refused.issues)).toContain("No price yet: Hinge bolt");
	expect(await invoiceSnapshot(draft.id)).toEqual(before);
	await rows("delete from loose_part where id = ?", [open]);
});

test("an imported invoice keeps its own amounts, and can be issued", async () => {
	await rows(
		"update invoice_line set description = 'Agreed price', amount = 1 where order_id = ?",
		[first.id],
	);
	expect((await load()).changed).toEqual([]);
	expect(await issue()).toMatchObject({ status: 200 });
	expect((await linesOf(draft.id))[0].amount).toBe(1);
});
