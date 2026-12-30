import { test, expect } from "vite-plus/test";

import {
	getOfficeThread,
	getFieldThread,
	postOfficeMessage,
	postFieldMessage,
} from "#lib/orders/messages/messages.remote.ts";
import { assignOrder, createOrders } from "#lib/orders/server/index.ts";
import { watchEvery, announceChange } from "#lib/server/changes.ts";
import { db } from "#lib/server/db/index.ts";
import { feedFor } from "#lib/server/live.ts";
import { getPortalNotifications } from "#routes/(mobile)/(customer)/notifications.remote.ts";
import { getMyNotifications } from "#routes/(mobile)/(engineer)/notifications.remote.ts";
import { getNotifications } from "#routes/office/shell.remote.ts";
import {
	as,
	north,
	south,
	rows,
	call,
	data,
	submit,
	organizationId,
} from "#unit/lib/server/harness/index.ts";
test("order conversation rings the other side and never logs message text", async () => {
	const [{ customer_id: customerId }] = await rows<{ customer_id: number }>(
		"select customer_id from portal_contact where email=? and organization_id=?",
		[north.customer.email, organizationId("north")],
	);
	const [{ id: engineerId }] = await rows<{ id: number }>(
		"select e.id from engineer e join user u on u.id=e.user_id where u.email=? and e.organization_id=?",
		[north.engineer.email, organizationId("north")],
	);
	const { id, number } = await as(north.owner, () =>
		db.transaction(async (tx) => {
			const [job] = await createOrders(tx, [
				{ customerId, type: "repair", description: "Thread test" },
			]);
			await assignOrder(tx, job.id, engineerId);
			return job;
		}),
	);
	const office = { number, text: "Access via the yard" };
	const field = { number, text: "At the gate" };
	const stream = watchEvery(organizationId("north"), ["order"]);
	const watching = stream.next();
	try {
		expect((await as(north.member, () => submit(postOfficeMessage, office))).status).toBe(200);
		const { value: burst } = await watching;
		if (!burst) throw Error("Missing message");
		expect(await as(north.engineer, () => feedFor()(burst))).toMatchObject([
			{ type: "order", id: String(id), action: "updated" },
		]);
		expect(await as(north.customer, () => feedFor()(burst))).toEqual([]);
	} finally {
		stream.stop();
	}
	const tenant = organizationId("north");
	const mixed = watchEvery(tenant, ["order"]);
	try {
		announceChange(tenant, "order", { id: String(id), action: "updated" });
		announceChange(tenant, "order", { id: String(id), action: "office_message" });
		const { value } = await mixed.next();
		if (!value) throw Error("Missing changes");
		expect(await as(north.customer, () => feedFor()(value))).toMatchObject([
			{ type: "order", id: String(id), action: "updated", stream: "record" },
		]);
		for (const who of [north.engineer, north.owner]) {
			expect((await as(who, () => feedFor()(value))).map(({ stream }) => stream)).toEqual([
				"record",
				"thread",
			]);
		}
	} finally {
		mixed.stop();
	}
	expect((await as(north.engineer, () => data(getFieldThread, number))).messages[0]).toMatchObject({
		field: false,
		text: office.text,
	});
	const bell = await as(north.engineer, () => data(getMyNotifications));
	expect(bell.entries[0]).toMatchObject({ category: "messages", link: number });
	expect(JSON.stringify(bell)).not.toContain(office.text);
	expect((await as(north.engineer, () => submit(postFieldMessage, field))).status).toBe(200);
	expect(
		(await as(north.owner, () => data(getOfficeThread, number))).messages.map((m) => m.text),
	).toEqual([field.text, office.text]);
	expect((await as(north.owner, () => data(getNotifications))).entries[0]).toMatchObject({
		category: "messages",
		subject: { target: { label: number } },
	});
	const log = await rows(
		"select action,note,changes from activity where subject_type='order' and subject_id=? and action in ('office_message','field_message')",
		[String(id)],
	);
	expect(log).toHaveLength(2);
	for (const msg of [office, field]) expect(JSON.stringify(log)).not.toContain(msg.text);
	for (const who of [north.customer, north.engineer]) {
		expect((await as(who, () => call(getOfficeThread, number))).status).toBe(403);
		expect((await as(who, () => submit(postOfficeMessage, office))).status).toBe(403);
	}
	expect((await as(north.customer, () => call(getFieldThread, number))).status).toBe(403);
	expect((await as(north.customer, () => submit(postFieldMessage, field))).status).toBe(403);
	const portal = await as(north.customer, () => data(getPortalNotifications));
	expect(portal.entries.some((e) => e.category === "messages")).toBe(false);
	expect(JSON.stringify(portal)).not.toContain(field.text);
	const outside = number;
	expect((await as(south.owner, () => call(getOfficeThread, outside))).status).toBe(404);
	expect(
		(await as(south.owner, () => submit(postOfficeMessage, { ...office, number: outside }))).status,
	).toBe(404);
	await rows('update "order" set engineer_id=null where id=?', [id]);
	await rows("delete from order_colleague where order_id=?", [id]);
	expect((await as(north.engineer, () => call(getFieldThread, number))).status).toBe(404);
	expect((await as(north.engineer, () => submit(postFieldMessage, field))).status).toBe(404);
	expect(
		(await as(north.engineer, () => data(getMyNotifications))).entries.some(
			(e) => e.category === "messages" && e.link === number,
		),
	).toBe(false);
});
