/**
 * A draft whose order changes afterwards, on the seeded database: it keeps its amounts, says which
 * order costs something else now, can't be issued like that, and takes over the new amounts when
 * asked. An invoice imported from another system keeps the amounts agreed there.
 */
import { beforeEach, expect, test } from "vite-plus/test";

import { updateOrder } from "#lib/orders/order.remote.ts";
import {
	addLine,
	keepAmounts,
	removeLine,
	updateAmounts,
} from "#modules/invoices/detail/draft.remote.ts";
import { issueInvoice, voidInvoice } from "#modules/invoices/invoice-status.remote.ts";
import { createInvoice, getBillable, getInvoice } from "#modules/invoices/invoices.remote.ts";
import { editForm } from "#unit/lib/orders/server/order-form.test-support.ts";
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
/** Keeps the amounts of `seen`: what the page showed of the changed orders. */
const keep = (seen: { id: number; billed: number; total: number }[]) =>
	as(north.member, () =>
		submit(keepAmounts, {
			id: String(draft.id),
			orders: seen.map(({ id, billed, total }) => ({
				id: String(id),
				billed: String(billed),
				total: String(total),
			})),
		}),
	);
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
				message: `${first.number} costs something else now than on this invoice; update or keep the amounts first`,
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

test("its amounts can be kept, logged, until the order costs something else again", async () => {
	const before = (await linesOf(draft.id)).map((line) => line.amount);
	await addPart(first);
	const [seen] = (await load()).changed;

	// Changed again after the page showed it: nothing is kept unseen.
	const later = (await addPart(first))!;
	expect(await keep([seen])).toMatchObject({
		status: 400,
		issues: [{ message: "The amounts changed again meanwhile. Check them and choose again." }],
	});
	await rows("delete from loose_part where id = ?", [later]);

	expect(await keep([seen])).toMatchObject({ status: 200 });
	expect((await load()).changed).toEqual([]);
	expect((await linesOf(draft.id)).map((line) => line.amount)).toEqual(before);
	const entry = (await activityAbout("invoice", draft.id, northId)).at(-1)!;
	expect(entry.note).toMatch(new RegExp(`^${first.number}: €.+ kept, now costs €.+$`));

	await addPart(first);
	const [again] = (await load()).changed;
	expect(again).toMatchObject({ billed: seen.billed, total: seen.total + 400 });
	expect((await issue()).status).toBe(400);
	expect(await keep([again])).toMatchObject({ status: 200 });
	expect(await issue()).toMatchObject({ status: 200 });
	expect((await linesOf(draft.id)).map((line) => line.amount)).toEqual(before);
});

test("amounts aren't kept when each order's differ from what was seen, but not their sum", async () => {
	const part = (await addPart(first))!;
	await addPart(second);
	await addPart(second);
	const seen = (await load()).changed;
	await rows("update loose_part set order_id = ? where id = ?", [second.id, part]);
	await addPart(first, 300);
	await rows("update loose_part set unit_price = 100 where id = ?", [part]);
	const now = (await load()).changed;
	const totals = (each: typeof seen) => each.reduce((sum, { total }) => sum + total, 0);
	expect(totals(now)).toBe(totals(seen));
	const before = await invoiceSnapshot(draft.id);
	expect((await keep(seen)).status).toBe(400);
	expect((await keep(now.slice(1))).status).toBe(400);
	expect(await invoiceSnapshot(draft.id)).toEqual(before);
	expect(await keep(now)).toMatchObject({ status: 200 });
	expect((await load()).changed).toEqual([]);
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

test("an order that is another customer's by now isn't put on it", async () => {
	await addPart(first);
	const other = await value<number>(
		"select id from customer where organization_id = ? and id <> ? limit 1",
		[northId, first.customerId],
	);
	const move = (to: number) =>
		rows(`update "order" set customer_id = ? where id = ?`, [to, first.id]);
	const before = await invoiceSnapshot(draft.id);
	// Its units and site are the customer's: only its own row matters here.
	await rows("delete from order_unit where order_id = ?", [first.id]);
	await rows("delete from order_site where order_id = ?", [first.id]);
	await move(other!);
	expect(await update()).toMatchObject({
		status: 400,
		issues: [
			{
				message: `${first.number} is another customer's order now; remove it from this invoice first`,
			},
		],
	});
	expect(await invoiceSnapshot(draft.id)).toEqual(before);
	await move(first.customerId);
});

/** Another customer of North's, and the order form's fields that move an order to them. */
async function moveTo(order: Order, customerId: number, changes = {}) {
	const form = await editForm(north.member, order.number, {
		customerId: String(customerId),
		equipmentIds: [],
		siteId: "",
		...changes,
	});
	return as(north.member, () => submit(updateOrder, form));
}
const otherCustomer = async () =>
	(await value<number>("select id from customer where organization_id = ? and id <> ? limit 1", [
		northId,
		first.customerId,
	]))!;

test("an order on a draft can't move to another customer until it's off the draft", async () => {
	const other = await otherCustomer();
	expect(await moveTo(first, other)).toMatchObject({
		status: 400,
		issues: [
			{
				path: ["customerId"],
				message: `This order is on draft invoice ${draft.number}. Remove it there before you change the customer.`,
			},
		],
	});
	expect(await value('select customer_id from "order" where id = ?', [first.id])).toBe(
		first.customerId,
	);
	// Its other fields can change.
	expect(await moveTo(first, first.customerId, { description: "Revised" })).toMatchObject({
		status: 303,
	});

	const line = (await linesOf(draft.id)).find((each) => each.order_id === first.id)!;
	await as(north.member, () => submit(removeLine, { kind: "invoice", id: String(line.id) }));
	expect(await moveTo(first, other)).toMatchObject({ status: 303 });
	expect(await moveTo(first, first.customerId)).toMatchObject({ status: 303 });
});

test("a draft with another customer's order from before that isn't issued; the order can move back", async () => {
	const other = await otherCustomer();
	await rows("delete from order_unit where order_id = ?", [first.id]);
	await rows("delete from order_site where order_id = ?", [first.id]);
	await rows(`update "order" set customer_id = ? where id = ?`, [other, first.id]);
	expect(await issue()).toMatchObject({
		status: 400,
		issues: [
			{
				message: `${first.number} is another customer's order now; remove it from this invoice first`,
			},
		],
	});
	expect((await invoiceOf(draft.number, northId)).status).toBe("draft");
	expect(await moveTo(first, other, { description: "Still theirs" })).toMatchObject({
		status: 303,
	});
	expect(await moveTo(first, first.customerId)).toMatchObject({ status: 303 });
});

test("a draft isn't issued while an order on it is no longer completed; nothing moves", async () => {
	const reopen = (status: string) =>
		rows(`update "order" set status = ? where id = ?`, [status, second.id]);
	const before = [
		await invoiceSnapshot(draft.id),
		await activityAbout("invoice", draft.id, northId),
	];
	await reopen("in_progress");
	expect(await issue()).toMatchObject({
		status: 400,
		issues: [{ message: expect.stringContaining(second.number) }],
	});
	expect([
		await invoiceSnapshot(draft.id),
		await activityAbout("invoice", draft.id, northId),
	]).toEqual(before);
	expect(await value('select status from "order" where id = ?', [first.id])).toBe("completed");
	await reopen("completed");
	expect(await issue()).toMatchObject({ status: 200 });
});

test("an order gains and loses an adjustment, and its other lines keep their rows", async () => {
	const before = await linesOf(draft.id);
	// As if a contract had covered part of it when it was put on the draft.
	const [line] = before;
	await rows(
		`insert into invoice_line (organization_id, invoice_id, description, quantity, unit_price, amount, order_id)
		 values (?, ?, 'Covered', 1, -100, -100, ?)`,
		[northId, draft.id, line.order_id],
	);
	await update();
	expect(await linesOf(draft.id)).toEqual(before);
});

test("an imported invoice keeps its own amounts, and can be issued", async () => {
	const [line] = await linesOf(draft.id);
	await rows("update invoice_line set amount = 1 where id = ?", [line.id]);
	expect((await load()).changed).toHaveLength(1);
	await rows(
		`insert into import_record (organization_id, source, target, locator, source_hash, target_hash)
		 values (?, 'test/invoice_line/1', 'invoice_line', ?, '', '')`,
		[northId, JSON.stringify({ id: line.id })],
	);
	expect((await load()).changed).toEqual([]);
	expect(await issue()).toMatchObject({ status: 200 });
	expect((await linesOf(draft.id))[0].amount).toBe(1);
});

test("an order a contract covers in part gets its price and what's covered of now", async () => {
	const customers = await rows<{ id: number }>(
		`select distinct customer_id as id from contract where organization_id = ?`,
		[northId],
	);
	let covered: { id: number; total: number } | undefined;
	for (const customer of customers) {
		const { orders } = await as(north.member, () => data(getBillable, customer.id));
		covered = orders.find((order) => order.lines.length > 1 && order.total > 0);
		if (!covered) continue;
		const made = await as(north.member, () =>
			submit(createInvoice, {
				customerId: String(customer.id),
				orderIds: [String(covered!.id)],
				items: [],
			}),
		);
		draft = await invoiceOf(decodeURIComponent(made.location!.split("/").at(-1)!), northId);
		break;
	}
	const ids = (await linesOf(draft.id)).map((line) => line.id);
	expect((await load()).changed).toEqual([]);
	await rows(
		`insert into loose_part (organization_id, order_id, name, quantity, unit, unit_price)
		 values (?, ?, 'Hinge bolt', 1, 'pcs', 400)`,
		[northId, covered!.id],
	);
	const [changed] = (await load()).changed;
	expect(changed).toMatchObject({ id: covered!.id, billed: covered!.total });
	expect(await update()).toMatchObject({ status: 200 });
	const after = await linesOf(draft.id);
	expect(after.map((line) => line.id)).toEqual(ids);
	expect(sumOf(after.filter((line) => line.order_id === covered!.id))).toBe(changed.total);
});
