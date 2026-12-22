import { beforeAll, expect, test, vi } from "vite-plus/test";

import { manualOrderStatuses, type ManualOrderStatus } from "#lib/models.ts";
import { moduleIds } from "#lib/modules/ids.ts";
import { saving, units } from "#lib/orders/extensions.ts";
import { bulkAssignOrders, bulkSetOrderStatus } from "#lib/orders/list/order-bulk.remote.ts";
import { setOrderStatus } from "#lib/orders/list/order-status.remote.ts";
import { transitionOrder } from "#lib/orders/server/lifecycle.ts";
import * as mail from "#lib/orders/server/reporter-mail.ts";
import { db } from "#lib/server/db/index.ts";
import { generatedServerModules } from "#lib/server/modules/hooks.gen.ts";
import { undo } from "#routes/(app)/undo.remote.ts";
import { addNote, startWork } from "#routes/(field)/my/portal.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { tenantDump } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
let erik: number;
let next = 80000;
beforeAll(async () => {
	for (const id of moduleIds)
		await rows("insert or ignore into organization_module(organization_id,module_id) values(?,?)", [
			org,
			id,
		]);
	erik = await value<number>(
		"select e.id from engineer e join user u on e.user_id=u.id where e.organization_id=? and u.email=?",
		[org, north.engineer.email],
	);
});

async function fixture(from: ManualOrderStatus = "quote", engineer: number | null = erik) {
	const number = `ORD-2026-${next++}`;
	const [unit] = await rows<{ id: number; customer_id: number }>(
		"select id,customer_id from equipment where organization_id=? limit 1",
		[org],
	);
	const id = await value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description,engineer_id,scheduled_for) values(?,?,?,'inspection','quote','normal','Test',?,1700000000) returning id`,
		[org, number, unit.customer_id, engineer],
	);
	await rows(
		"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,0)",
		[org, id, unit.customer_id, unit.id],
	);
	await rows(
		"insert into checklist(organization_id,order_id,equipment_id,template_id,name,validity_months,kind,status) values(?,?,?,1,'Test',12,'inspection','completed')",
		[org, id, unit.id],
	);
	await rows("insert into partner_order_classification(organization_id,order_id) values(?,?)", [
		org,
		id,
	]);
	const lines = await rows(
		"insert into order_line(organization_id,order_id,material_id,quantity,unit_price) select ?,?,id,1,unit_price from material where organization_id=? and stock>=1 order by stock desc limit 2 returning material_id",
		[org, id, org],
	);
	expect(lines).toHaveLength(2);
	if (from !== "quote")
		await as(north.owner, () =>
			db.transaction((tx) => transitionOrder(tx, { verb: "set", id, to: from })),
		);
	if (from === "completed")
		await rows('update "order" set completed_at=1700010000 where id=?', [id]);
	return { id, number };
}

const change = (id: number, status: ManualOrderStatus) =>
	as(north.member, () => data(setOrderStatus, { id, status }));
const assign = (id: number, engineerId: number | null) =>
	as(north.member, () => data(bulkAssignOrders, { target: { ids: [id] }, engineerId }));
const back = (token: string) => as(north.member, () => call(undo, { token }));
const statusOf = (id: number) => value('select status from "order" where id=?', [id]);
const dump = () => tenantDump(org, { except: ["stock_movement"] });
const ledger = () =>
	rows(
		`select order_id,material_id,round(sum(quantity),2) as total from stock_movement where organization_id=? group by order_id,material_id having total<>0 order by order_id,material_id`,
		[org],
	);
const held = (id: number) =>
	value("select -coalesce(sum(quantity),0) from stock_movement where order_id=?", [id]);

const pairs = manualOrderStatuses.flatMap((from) =>
	manualOrderStatuses.filter((to) => to !== from).map((to) => ({ from, to })),
);
test.each(pairs)("$from → $to and back with every module enabled", async ({ from, to }) => {
	const { id } = await fixture(from);
	const before = await dump();
	const sums = await ledger();
	const result = await change(id, to);
	expect(await statusOf(id)).toBe(to);
	expect(await held(id)).toBe(to === "quote" || to === "cancelled" ? 0 : 2);
	expect(result).toMatchObject({ undo: { records: 1 } });
	expect(await back(result.undo!.token)).toMatchObject({ status: 200, data: { done: 1 } });
	expect(await ledger()).toEqual(sums);
	expect(await dump()).toEqual(before);
});

test("the fixture covers every contributor to saving orders and their units", () => {
	const contributors = (hook: typeof saving | typeof units) =>
		generatedServerModules()
			.filter((mod) => mod.contributions.some((c) => c.point === hook))
			.map((mod) => mod.id)
			.sort();
	expect(contributors(saving)).toEqual(["checklists", "materials", "partner-programme"]);
	expect(contributors(units)).toEqual(["checklists"]);
});

test("an engineer starting work prevents undoing their assignment", async () => {
	const { id } = await fixture("scheduled", null);
	const result = await assign(id, erik);
	expect(await as(north.engineer, () => submit(startWork, { id: String(id) }))).toMatchObject({
		status: 200,
	});
	expect(await back(result.undo!.token)).toMatchObject({
		status: 400,
		message: "Changed by Erik Visser since",
	});
	expect(await statusOf(id)).toBe("in_progress");
});

test("a colleague planning the order prevents undoing its status", async () => {
	const { id } = await fixture();
	const result = await change(id, "scheduled");
	await as(north.owner, () =>
		db.transaction((tx) =>
			transitionOrder(tx, {
				verb: "plan",
				id,
				engineerId: erik,
				day: Temporal.PlainDate.from("2026-03-01"),
				time: "12:00",
			}),
		),
	);
	expect(await back(result.undo!.token)).toMatchObject({
		status: 400,
		message: "Changed by Anouk de Vries since",
	});
});

test("the engineer's note survives undo", async () => {
	const { id } = await fixture("scheduled");
	const result = await change(id, "in_progress");
	expect(
		await as(north.engineer, () => submit(addNote, { id: String(id), text: "Door sticks" })),
	).toMatchObject({ status: 200 });
	expect(await back(result.undo!.token)).toMatchObject({ status: 200 });
	expect(await statusOf(id)).toBe("scheduled");
	expect(await value("select text from order_note where order_id=?", [id])).toBe("Door sticks");
});

test("a shortage refuses the whole undo with the materials message", async () => {
	const { id } = await fixture("scheduled");
	const result = await change(id, "cancelled");
	await rows(
		"update material set stock=0 where id=(select max(material_id) from order_line where order_id=?)",
		[id],
	);
	const before = await tenantDump(org);
	expect(await back(result.undo!.token)).toMatchObject({
		status: 400,
		message: expect.stringMatching(/Only 0 .* in stock/),
	});
	expect(await statusOf(id)).toBe("cancelled");
	expect(await tenantDump(org)).toEqual(before);
});

test("after materials comes back on, undo takes what the restored status needs", async () => {
	const { id } = await withoutModule("north", "materials", () => fixture("scheduled"));
	expect(await held(id)).toBe(0);
	const result = await change(id, "cancelled");
	expect(await back(result.undo!.token)).toMatchObject({ status: 200 });
	expect(await held(id)).toBe(2);
});

test("undo refuses a previous engineer who has become inactive", async () => {
	const { id } = await fixture();
	const result = await assign(id, null);
	await rows("update engineer set active=0 where id=?", [erik]);
	try {
		expect(await back(result.undo!.token)).toMatchObject({
			status: 400,
			message: expect.stringContaining("is no longer active"),
		});
		expect(await value('select engineer_id from "order" where id=?', [id])).toBeNull();
	} finally {
		await rows("update engineer set active=1 where id=?", [erik]);
	}
});

test("a reported order stays changed in a mixed batch and undo never tells the customer", async () => {
	const first = await fixture("scheduled"),
		second = await fixture("scheduled"),
		reported = await fixture();
	await rows(
		"insert into order_request(organization_id,order_id,reporter_name) values(?,?,'Reporter')",
		[org, reported.id],
	);
	const ids = [first.id, second.id, reported.id];
	const result = await as(north.member, () =>
		data(bulkSetOrderStatus, { target: { ids }, status: "cancelled" }),
	);
	expect(result).toMatchObject({
		done: 3,
		undo: { records: 2 },
		final: [{ label: reported.number, reason: "customer_told" }],
	});
	const tell = vi.spyOn(mail, "tellReporter");
	try {
		expect(await back(result.undo!.token)).toMatchObject({ status: 200, data: { done: 2 } });
		expect(tell).not.toHaveBeenCalled();
	} finally {
		tell.mockRestore();
	}
	expect(await Promise.all(ids.map(statusOf))).toEqual(["scheduled", "scheduled", "cancelled"]);
});

test("reopening and undoing restores the exact completion time", async () => {
	const { id } = await fixture("completed");
	const result = await change(id, "in_progress");
	expect(await back(result.undo!.token)).toMatchObject({ status: 200 });
	expect(await value('select completed_at from "order" where id=?', [id])).toBe(1700010000);
});

test("assigning the same engineer skips the order and says why", async () => {
	const { id, number } = await fixture();
	const result = await assign(id, erik);
	expect(result).toMatchObject({
		done: 0,
		skipped: [{ label: number, reason: `${number} is already assigned to this engineer` }],
	});
	expect(result.undo).toBeUndefined();
});

test("assigning a reported order and undoing it never mails the reporter", async () => {
	const { id } = await fixture("scheduled", null);
	await rows(
		"insert into order_request(organization_id,order_id,reporter_name) values(?,?,'Reporter')",
		[org, id],
	);
	const tell = vi.spyOn(mail, "tellReporter");
	try {
		const result = await assign(id, erik);
		expect(result.undo).toMatchObject({ records: 1 });
		expect(await back(result.undo!.token)).toMatchObject({ status: 200, data: { done: 1 } });
		expect(
			await value('select engineer_id from "order" where organization_id=? and id=?', [org, id]),
		).toBeNull();
		expect(tell).not.toHaveBeenCalled();
	} finally {
		tell.mockRestore();
	}
});

test("undoing assignment restores the previous engineer", async () => {
	const { id } = await fixture();
	const result = await assign(id, null);
	expect(await back(result.undo!.token)).toMatchObject({ status: 200 });
	expect(await value('select engineer_id from "order" where id=?', [id])).toBe(erik);
});

test("the status cell returns a final reason even for a reported order without a reporter account", async () => {
	const { id } = await fixture();
	await rows(
		"insert into order_request(organization_id,order_id,reporter_name) values(?,?,'Reporter')",
		[org, id],
	);
	expect(await change(id, "in_progress")).toEqual({ changed: true, final: "customer_told" });
});

test("restoring a status leaves the same inactive engineer in place", async () => {
	const { id } = await fixture();
	const result = await change(id, "scheduled");
	await rows("update engineer set active=0 where id=?", [erik]);
	try {
		expect(await back(result.undo!.token)).toMatchObject({ status: 200 });
		expect(await statusOf(id)).toBe("quote");
		expect(await value('select engineer_id from "order" where id=?', [id])).toBe(erik);
	} finally {
		await rows("update engineer set active=1 where id=?", [erik]);
	}
});
