import { test, expect } from "vite-plus/test";

import { getOrder } from "#lib/orders/order.remote.ts";
import {
	getPurchases,
	savePurchase,
	deletePurchase,
} from "#lib/orders/purchases/purchases.remote.ts";
import { mayRead } from "#lib/server/access/index.ts";
import {
	as,
	north,
	south,
	organizationId,
	call,
	data,
	submit,
	rows,
	value,
} from "#unit/lib/server/harness/index.ts";
test("office purchases stay private, separate from the order price and belong to one order", async () => {
	const [{ number }, other] = await rows<{ number: string }>(
		'select number from "order" where organization_id=? limit 2',
		[organizationId("north")],
	);
	const input = { number, id: "", reference: "PO-9", supplier: "Example", amount: 123.45 };
	const price = async () => (await as(north.member, () => data(getOrder, number))).totals;
	expect(
		(await as(north.owner, () => submit(savePurchase, { ...input, amount: 100000000 }))).status,
	).toBe(400);
	const before = await price();
	expect((await as(north.owner, () => submit(savePurchase, input))).status).toBe(200);
	const costs = () => as(north.member, () => data(getPurchases, number));
	expect((await costs()).total).toBe(12345);
	expect(await price()).toEqual(before);
	const id = String((await costs()).purchases[0].id);
	for (const who of [north.customer, north.engineer]) {
		expect((await as(who, () => call(getPurchases, number))).status).toBe(403);
		expect(await as(who, () => mayRead({ type: "order_purchase", id }))).toBe(false);
	}
	expect((await as(south.owner, () => submit(deletePurchase, { id }))).status).toBe(404);
	expect(
		(await as(north.owner, () => submit(savePurchase, { ...input, id, number: other.number })))
			.status,
	).toBe(404);
	expect(
		(await as(north.owner, () => submit(savePurchase, { ...input, id, amount: 10.01 }))).status,
	).toBe(200);
	expect((await costs()).total).toBe(1001);
	expect((await as(north.member, () => submit(deletePurchase, { id }))).status).toBe(200);
	expect((await costs()).total).toBe(0);
	expect(
		await value(
			"select count(*) from activity where subject_type='order_purchase' and subject_id=?",
			[id],
		),
	).toBe(3);
});
