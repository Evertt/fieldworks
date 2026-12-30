import { beforeAll, describe, expect, test, vi } from "vite-plus/test";

import { getSubjectActivity } from "#lib/components/activity/activity.remote.ts";
import { manualOrderStatuses, type ManualOrderStatus } from "#lib/models.ts";
import { moduleIds } from "#lib/modules/ids.ts";
import { saved, saving, units } from "#lib/orders/extensions.ts";
import {
	bulkAssignOrders,
	bulkDeleteOrders,
	bulkSetOrderStatus,
} from "#lib/orders/list/order-bulk.remote.ts";
import { getOrders } from "#lib/orders/list/order-list.remote.ts";
import { ordersList } from "#lib/orders/list/orders-list.ts";
import { setOrderStatus } from "#lib/orders/order-status.remote.ts";
import { deleteOrder, getOrder } from "#lib/orders/order.remote.ts";
import { saveOrderTime } from "#lib/orders/remotes.ts";
import { transitionOrder } from "#lib/orders/server/lifecycle.ts";
import * as mail from "#lib/orders/server/reporter-mail.ts";
import { db } from "#lib/server/db/index.ts";
import { generatedServerModules } from "#lib/server/modules/hooks.gen.ts";
import { operations } from "#lib/server/undo/operations.ts";
import { restoreDeletion } from "#lib/server/undo/restore.ts";
import {
	getPortalOrder,
	getPortalOrders,
} from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import {
	addNote,
	getMyOrder,
	getMyWork,
	startWork,
} from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { undo } from "#routes/office/undo.remote.ts";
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
import { keptOf, tenantDump } from "#unit/lib/server/undo/round-trip.test-support.ts";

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
	await rows(
		"insert into order_progress(organization_id,order_id,status_id,user_name) select ?,?,min(id),'Test' from progress_status where organization_id=?",
		[org, id, org],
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
	expect(contributors(saving)).toEqual([
		"automations",
		"checklists",
		// Only refuses a change of customer in the form: it stores nothing to undo.
		"invoices",
		"materials",
		"partner-programme",
	]);
	expect(contributors(saved)).toEqual(["partners"]);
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

test("editing completed hours does not take stock missed while materials was off", async () => {
	const { id } = await withoutModule("north", "materials", () => fixture("completed"));
	expect(await held(id)).toBe(0);
	expect(
		await as(north.member, () =>
			submit(saveOrderTime, {
				orderId: String(id),
				day: "2026-12-24",
				workStart: "08:00",
				workEnd: "10:00",
			}),
		),
	).toMatchObject({ status: 200 });
	expect(await held(id)).toBe(0);
});

test("putting back a decision never queues the returning status automation", async () => {
	const { id } = await fixture("scheduled");
	const automation = await value<number>(
		`insert into automation(organization_id,name,enabled,trigger,order_status,to_customer,to_engineers,to_reporter,alert) values(?,'Undo guard',1,'order','scheduled',0,0,0,1) returning id`,
		[org],
	);
	try {
		const result = await change(id, "cancelled");
		expect(await back(result.undo!.token)).toMatchObject({ status: 200 });
		expect(await statusOf(id)).toBe("scheduled");
		expect(
			await value("select count(*) from automation_run where automation_id=?", [automation]),
		).toBe(0);
	} finally {
		await rows("delete from automation where id=?", [automation]);
	}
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

describe("deleting an order", () => {
	const remove = (id: number) => as(north.member, () => submit(deleteOrder, { id: String(id) }));
	const removeAll = (ids: number[]) => as(north.member, () => data(bulkDeleteOrders, { ids }));
	test("deletion revokes colleagues too and undo restores their time and access", async () => {
		const { id, number } = await fixture("in_progress", null);
		await rows("delete from checklist where order_id=?", [id]);
		await rows("insert into order_colleague(organization_id,order_id,engineer_id) values(?,?,?)", [
			org,
			id,
			erik,
		]);
		const tripId = await value<number>(
			"insert into trip(organization_id,description,required,stop_count) values(?,'Undo',1,1) returning id",
			[org],
		);
		await rows("insert into trip_stop(organization_id,trip_id,order_id,position) values(?,?,?,1)", [
			org,
			tripId,
			id,
		]);
		await rows(
			"insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_minutes) values(?,?,?,'Erik','2026-12-24',45)",
			[org, id, erik],
		);
		const result = await removeAll([id]);
		expect(result).toMatchObject({ done: 1, skipped: [] });
		const changes = await value<string>(
			"select changes from activity where subject_type='order' and subject_id=? and action='deleted'",
			[String(id)],
		);
		expect(JSON.parse(changes)).toEqual({ colleagueIds: [[erik], []] });
		expect(await as(north.engineer, () => call(getMyOrder, number))).toMatchObject({ status: 404 });
		expect(await back(result.undo!.token)).toMatchObject({ status: 200 });
		expect((await as(north.engineer, () => data(getMyOrder, number))).time).toMatchObject([
			{ workMinutes: 45, changeable: true },
		]);
	});

	const exists = async (id: number) =>
		(await value<number>('select count(*) from "order" where id=?', [id])) === 1;
	const kept = () => value<number>("select count(*) from deletion where organization_id=?", [org]);

	/** A deletable order of the portal contact's customer with everything an order can have. */
	async function full(from: ManualOrderStatus = "scheduled") {
		const made = await fixture(from);
		const { id } = made;
		const customer = await value<number>(
			"select customer_id from portal_contact p join user u on u.id=p.user_id where p.organization_id=? and u.email=?",
			[org, north.customer.email],
		);
		const units = await rows<{ id: number }>(
			"select id from equipment where organization_id=? and customer_id=? order by id limit 2",
			[org, customer],
		);
		expect(units).toHaveLength(2);
		await rows("delete from checklist where order_id=?", [id]);
		await rows("delete from order_unit where order_id=?", [id]);
		await rows('update "order" set customer_id=? where id=?', [customer, id]);
		for (const [position, unit] of units.entries()) {
			await rows(
				"insert into order_unit(organization_id,order_id,customer_id,equipment_id,position) values(?,?,?,?,?)",
				[org, id, customer, unit.id, position],
			);
		}
		const checklist = await value<number>(
			"insert into checklist(organization_id,order_id,equipment_id,template_id,name,validity_months,kind,status) values(?,?,?,1,'Test',12,'inspection','draft') returning id",
			[org, id, units[0].id],
		);
		await rows(
			"insert into checklist_result(organization_id,checklist_id,text,position) values(?,?,'Point',0)",
			[org, checklist],
		);
		await rows(
			"insert into order_work(organization_id,order_id,text) values(?,?,'Adjusted the valve')",
			[org, id],
		);
		await rows("insert into order_note(organization_id,order_id,text) values(?,?,'Note')", [
			org,
			id,
		]);
		await rows(
			"insert into order_signoff(organization_id,order_id,signer_name,signature,signed_at) values(?,?,'A','data:image/png;base64,abc',12345)",
			[org, id],
		);
		await rows(
			"insert into order_photo(organization_id,order_id,position,object_key,content_type,size) values(?,?,0,?,'image/png',1)",
			[org, id, `${org}/orders/${id}.png`],
		);
		await rows(
			"insert into order_request(organization_id,order_id,reporter_name) values(?,?,'Reporter')",
			[org, id],
		);
		await rows(
			"insert into order_site(organization_id,order_id,customer_id,site_id) select organization_id,?,customer_id,site_id from equipment where id=?",
			[id, units[0].id],
		);
		await rows(
			"insert into order_document(organization_id,order_id,title,customer_visible,object_key,content_type,size,filename) values(?,?,'Plan',1,?,'application/pdf',8,'plan.pdf')",
			[org, id, `${org}/order-documents/${id}.pdf`],
		);
		return { ...made, checklist };
	}

	test.each(["scheduled", "completed", "quote"] as const)(
		"a %s order comes back with everything on it, and its stock",
		async (from) => {
			const { id, number } = await full(from);
			const [before, sums] = [await dump(), await ledger()];
			const answer = await remove(id);
			expect(answer).toMatchObject({
				status: 200,
				data: { location: "/orders", undo: { records: 1 } },
			});
			const gone = await dump();
			for (const table of [
				"order",
				"order_unit",
				"order_line",
				"order_note",
				"order_work",
				"order_photo",
				"order_site",
				"order_document",
				"order_signoff",
				"order_request",
				"checklist",
				"checklist_result",
				"partner_order_classification",
			])
				expect(gone[table].length, table).toBeLessThan(before[table].length);
			expect(await held(id)).toBe(0);

			const undone = await back(answer.data!.undo!.token);
			expect(undone).toMatchObject({
				status: 200,
				data: { done: 1, link: { type: "order", target: { id: String(id), label: number } } },
			});
			expect(await dump()).toEqual(before);
			expect(await ledger()).toEqual(sums);
			expect(await held(id)).toBe(from === "quote" ? 0 : 2);

			await remove(id);
			const deletion = await keptOf("order", id);
			await as(north.owner, () => restoreDeletion(deletion, operations()));
			expect(await dump()).toEqual(before);
			expect(await ledger()).toEqual(sums);
		},
	);

	test("with materials off all along a quote's lines come back too", async () => {
		await withoutModule("north", "materials", async () => {
			const { id } = await full("quote");
			const before = await tenantDump(org);
			const answer = await remove(id);
			expect(await exists(id)).toBe(false);
			expect(await back(answer.data!.undo!.token)).toMatchObject({ status: 200 });
			expect(await tenantDump(org)).toEqual(before);
			expect(await value("select count(*) from order_line where order_id=?", [id])).toBe(2);
		});
	});

	/** Logs an entry of its own whenever an order goes, as a hook that does more would. */
	async function withSecondEntry(work: () => Promise<void>) {
		await rows(
			`create trigger second_entry after delete on "order" begin
			 insert into activity(organization_id,user_name,action,subject_type,subject_id,subject_label)
			 values(old.organization_id,'Hook','updated','customer',old.customer_id,'CUST'); end`,
		);
		try {
			await work();
		} finally {
			await rows("drop trigger second_entry");
		}
	}

	test("one that changes more is refused from the page, and deletes nothing", async () => {
		const { id } = await full();
		const before = await tenantDump(org);
		const keeping = await kept();
		await withSecondEntry(async () => {
			expect(await remove(id)).toMatchObject({
				status: 400,
				issues: [{ message: "This change can't be undone" }],
			});
		});
		expect(await tenantDump(org)).toEqual(before);
		expect(await kept()).toBe(keeping);
	});

	test("in bulk it goes, is kept, and isn't among those Undo covers", async () => {
		const first = await full();
		await withSecondEntry(async () => {
			const keeping = await kept();
			const result = await removeAll([first.id]);
			expect(result).toMatchObject({
				done: 1,
				final: [{ label: first.number, reason: "more_changed" }],
			});
			expect(result.undo).toBeUndefined();
			expect(await exists(first.id)).toBe(false);
			expect(await kept()).toBe(keeping + 1);
			expect(
				await value(
					"select count(*) from deletion_row r join deletion d on d.id=r.deletion_id where d.subject_id=? and r.table_name='order_line'",
					[first.id],
				),
			).toBe(2);
		});
	});

	test("two deleted together come back together, without a link", async () => {
		const [first, second] = [await full(), await full("quote")];
		const before = await dump();
		const result = await removeAll([first.id, second.id]);
		expect(result).toMatchObject({ done: 2, undo: { records: 2 } });
		const undone = await back(result.undo!.token);
		expect(undone).toMatchObject({ status: 200, data: { done: 2 } });
		expect(undone.data).not.toHaveProperty("link");
		expect(await dump()).toEqual(before);
	});

	test("when only one of two comes back, the answer links to it and says why not the other", async () => {
		const [short, whole] = [await full(), await full("quote")];
		const result = await removeAll([short.id, whole.id]);
		const [{ material_id: material }] = await rows<{ material_id: number }>(
			`select json_extract(r."values",'$.material_id') as material_id from deletion_row r
			 join deletion d on d.id=r.deletion_id where d.subject_id=? and r.table_name='order_line' limit 1`,
			[short.id],
		);
		const stock = await value<number>("select stock from material where id=?", [material]);
		await rows("update material set stock=0 where id=?", [material]);
		try {
			expect(await back(result.undo!.token)).toMatchObject({
				status: 200,
				data: {
					done: 1,
					skipped: [{ label: short.number, reason: expect.stringMatching(/in stock/) }],
					link: { type: "order", target: { id: String(whole.id), label: whole.number } },
				},
			});
			expect([await exists(short.id), await exists(whole.id)]).toEqual([false, true]);
		} finally {
			await rows("update material set stock=? where id=?", [stock, material]);
		}
	});

	test("nobody finds it while it can come back, and everybody does after", async () => {
		const { id, number } = await full();
		const query = {
			q: number,
			filters: {},
			sort: [],
			group: null,
			pageIndex: 0,
			pageSize: ordersList.pageSize,
		};
		const seen = async () => ({
			list: (await as(north.owner, () => data(getOrders, query))).rowCount,
			page: (await as(north.owner, () => call(getOrder, number))).status,
			work: JSON.stringify(await as(north.engineer, () => data(getMyWork))).includes(number),
			job: (await as(north.engineer, () => call(getMyOrder, number))).status,
			portal: JSON.stringify(await as(north.customer, () => data(getPortalOrders))).includes(
				number,
			),
			report: (await as(north.customer, () => call(getPortalOrder, number))).status,
		});
		const everywhere = { list: 1, page: 200, work: true, job: 200, portal: true, report: 200 };
		expect(await seen()).toEqual(everywhere);
		const answer = await remove(id);
		expect(await seen()).toEqual({
			list: 0,
			page: 404,
			work: false,
			job: 404,
			portal: false,
			report: 404,
		});
		expect(
			await as(north.owner, () => call(setOrderStatus, { id, status: "quote" })),
		).toMatchObject({ status: 404 });
		expect(await remove(id)).toMatchObject({ status: 404 });
		expect(await back(answer.data!.undo!.token)).toMatchObject({ status: 200 });
		expect(await seen()).toEqual(everywhere);
	});

	test("stock used meanwhile refuses the undo, and the order stays deleted", async () => {
		const { id } = await full();
		const [{ material_id: material }] = await rows<{ material_id: number }>(
			"select material_id from order_line where order_id=? limit 1",
			[id],
		);
		const answer = await remove(id);
		const stock = await value<number>("select stock from material where id=?", [material]);
		await rows("update material set stock=0 where id=?", [material]);
		const before = await tenantDump(org);
		expect(await back(answer.data!.undo!.token)).toMatchObject({
			status: 400,
			message: expect.stringMatching(/Only 0 .* in stock/),
		});
		expect(await exists(id)).toBe(false);
		expect(await tenantDump(org)).toEqual(before);
		await rows("update material set stock=? where id=?", [stock, material]);
		expect(await back(answer.data!.undo!.token)).toMatchObject({ status: 200 });
	});

	test("what is refused today still is, offers nothing and keeps nothing", async () => {
		const { id: checked, checklist } = await full();
		await rows("update checklist_result set result='approved' where checklist_id=?", [checklist]);
		const invoiced = await value<number>(
			`select id from "order" where organization_id=? and status='invoiced' limit 1`,
			[org],
		);
		const before = await tenantDump(org);
		const keeping = await kept();
		for (const [id, reason] of [
			[checked, /filled in/],
			[invoiced, /invoiced/],
		] as const) {
			expect(await remove(id)).toMatchObject({
				status: 400,
				issues: [{ message: expect.stringMatching(reason) }],
			});
			const bulk = await removeAll([id]);
			expect(bulk).toMatchObject({
				done: 0,
				skipped: [{ reason: expect.stringMatching(reason) }],
			});
			expect(bulk.undo).toBeUndefined();
		}
		expect(await tenantDump(org)).toEqual(before);
		expect(await kept()).toBe(keeping);
	});

	test("its history links to it again once it's back", async () => {
		const { id, number } = await full();
		const targets = async () =>
			(
				await as(north.owner, () => data(getSubjectActivity, { type: "order", id: String(id) }))
			).map((entry) => entry.subject.target);
		const answer = await remove(id);
		expect(new Set(await targets())).toEqual(new Set([null]));
		await back(answer.data!.undo!.token);
		const after = await targets();
		expect(after.length).toBeGreaterThan(1);
		for (const target of after) expect(target).toEqual({ id: String(id), label: number });
	});
});
