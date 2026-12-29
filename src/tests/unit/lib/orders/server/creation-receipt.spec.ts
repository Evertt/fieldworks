import { expect, test } from "vite-plus/test";

import { createOrder, getOrderFormOptions } from "#lib/orders/order.remote.ts";
import { as, data, north, south, submit, value } from "#unit/lib/server/harness/index.ts";

async function draft() {
	const { customers, draftOwner } = await as(north.member, () => data(getOrderFormOptions));
	return {
		clientKey: crypto.randomUUID(),
		draftOwner,
		on: "planner",
		customerId: String(customers[0].id),
		engineerId: "",
		type: "repair",
		status: "quote",
		priority: "normal",
		description: "Inspect door tracks",
		scheduledFor: "",
		scheduledTime: "",
		laborHours: 0,
	};
}

test("concurrent sends and a later retry give the same number, with one order and one receipt", async () => {
	const input = await draft();
	const send = () => as(north.member, () => submit(createOrder, input));
	const [first, second] = await Promise.all([send(), send()]);
	expect(first.data?.number).toBeTruthy();
	expect(second.data).toEqual(first.data);
	expect((await send()).data).toEqual(first.data);
	expect(
		await value('select count(*) from "order" where description = ?', [input.description]),
	).toBe(1);
	expect(
		await value("select count(*) from order_creation where client_key = ?", [input.clientKey]),
	).toBe(1);

	for (const actor of [north.owner, south.member]) {
		const other = await as(actor, () => submit(createOrder, input));
		expect(other.status).toBe(400);
		expect(other.data).toBeUndefined();
	}
	const changed = await as(north.member, () =>
		submit(createOrder, { ...input, description: "Changed after commit" }),
	);
	expect(changed.status).toBe(400);
	expect(
		await value('select count(*) from "order" where description = ?', ["Changed after commit"]),
	).toBe(0);
});

test("a refusal consumes no key and can be corrected", async () => {
	const input = await draft();
	const bad = await as(north.member, () =>
		submit(createOrder, { ...input, customerId: "99999999" }),
	);
	expect(bad.status).toBe(400);
	expect(
		await value("select count(*) from order_creation where client_key = ?", [input.clientKey]),
	).toBe(0);
	const good = await as(north.member, () => submit(createOrder, input));
	expect(good.data?.number).toBeTruthy();
});
