/**
 * The tenant's own statuses and its automations on the seeded database: who gives a status, what an
 * order's step, a status and a date set off, and that South reaches none of North's.
 */
import { beforeEach, expect, test, vi } from "vite-plus/test";

import { currentDay, dayOf } from "#lib/dates.ts";
import { requestExternalOrder, createOrders, transitionOrder } from "#lib/orders/server/index.ts";
import { db } from "#lib/server/db/index.ts";
import { pendingCallbacks } from "#lib/server/db/serialize.ts";
import type { Mail } from "#lib/server/mail/index.ts";
import { notificationTray } from "#lib/server/notifications/index.ts";
import {
	getClientProgress,
	getFieldProgress,
	getOrderProgress,
	giveFieldStatus,
	giveOrderStatus,
} from "#modules/automations/progress/progress.remote.ts";
import { giveInOffice, runDates } from "#modules/automations/server/engine.ts";
import {
	addAutomation,
	addStatus,
	deleteStatus,
	editAutomation,
	editStatus,
	getAutomationSettings,
} from "#modules/automations/settings/settings.remote.ts";
import { versionOf } from "#unit/lib/server/activity/version.test-support.ts";
import {
	as,
	asSystem,
	call,
	data,
	north,
	rows,
	shltr,
	south,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const observed = vi.hoisted(() => vi.fn());
const sent = vi.hoisted(() => [] as Mail[]);
vi.mock("#lib/server/mail/index.ts", async (importOriginal) => ({
	...(await importOriginal<object>()),
	sendMail: async (mail: Mail, options?: { requireTransport?: boolean }) => {
		if (mail.to === "offline@mail.example" && options?.requireTransport)
			throw new Error("Mail transport unavailable");
		await observed(mail);
		if (mail.to === "broken@mail.example") throw new Error("Mailbox unavailable");
		sent.push(mail);
	},
}));
beforeEach(() => void sent.splice(0));

const statusId = async (name: string, org = "org-north") =>
	String(
		await value<number>("select id from progress_status where organization_id = ? and name = ?", [
			org,
			name,
		]),
	);
const orderIn = async (status: string, org = "org-north") =>
	(
		await rows<{ id: number; number: string; customerId: number }>(
			`select id, number, customer_id customerId from "order" where organization_id = ? and status = ? order by id desc`,
			[org, status],
		)
	)[0];
const runs = (name: string) =>
	rows<{ state: string; problem: string | null; order_id: number }>(
		"select r.* from automation_run r join automation a on a.id = r.automation_id where a.name = ? order by r.id",
		[name],
	);
/** An automation's form with only what a test says. */
const form = (fields: Record<string, unknown>) => ({
	enabled: true,
	when: "order:completed",
	onlyTypes: [],
	onlyPriorities: [],
	customerIds: [],
	address: "",
	subject: "",
	body: "",
	setStatusId: "",
	...fields,
});
const add = async (fields: Record<string, unknown>) => {
	const answer = await as(north.owner, () => submit(addAutomation, form(fields)));
	expect(answer.status).toBe(200);
};

test("the office gives an order a status, which mails its customer", async () => {
	const job = await orderIn("scheduled");
	const answer = await as(north.member, async () =>
		submit(giveOrderStatus, {
			orderId: String(job.id),
			statusId: await statusId("Wacht op onderdelen"),
			note: "Veer besteld",
		}),
	);
	expect(answer.status).toBe(200);
	const { history } = await as(north.member, () => data(getOrderProgress, job.number));
	expect(history[0]).toMatchObject({ name: "Wacht op onderdelen", note: "Veer besteld" });
	const email = await value("select email from customer where id = ?", [job.customerId]);
	expect(sent).toHaveLength(1);
	expect(sent[0]).toMatchObject({
		to: email,
		subject: `Opdracht ${job.number} wacht op onderdelen`,
	});
	expect(sent[0].text).toContain(`/portal/orders/${job.number}`);
	expect(sent[0].text).not.toContain("{{");
});

test("engineers give only their statuses, on their own orders, and the office hears an alert", async () => {
	const engineerId = await value<number>(
		"select e.id from engineer e join user u on u.id = e.user_id where e.organization_id = 'org-north' and u.email = ?",
		[north.engineer.email],
	);
	const [own] = await rows<{ id: number; number: string }>(
		`select id, number from "order" where engineer_id = ? and status in ('scheduled', 'in_progress')`,
		[engineerId],
	);
	const [other] = await rows<{ id: number }>(
		`select id from "order" where organization_id = 'org-north' and engineer_id <> ? and id not in (select order_id from order_colleague) and status = 'scheduled'`,
		[engineerId],
	);
	const give = (orderId: number, id: string) =>
		as(north.engineer, () =>
			submit(giveFieldStatus, { orderId: String(orderId), statusId: id, note: "" }),
		);
	const absent = await statusId("Klant niet aanwezig");
	expect((await give(other.id, absent)).status).toBe(404);
	expect((await give(own.id, await statusId("Onderdelen binnen"))).status).toBe(400);
	expect((await give(own.id, absent)).status).toBe(200);
	const field = await as(north.engineer, () => data(getFieldProgress, own.number));
	expect(field.history[0].name).toBe("Klant niet aanwezig");
	expect(field.choices.map(({ name }) => name)).not.toContain("Onderdelen binnen");
	expect(
		await value(
			"select count(*) from activity where action = 'alerted' and parent_id = ? and user_id is null",
			[String(own.id)],
		),
	).toBe(1);
	const bell = await as(north.member, () => notificationTray("office"));
	expect(JSON.stringify(bell)).toContain("Kantoor belt de klant");
});

test("a customer reads only the statuses meant for them, without who gave them", async () => {
	const [job] = await rows<{ id: number; number: string }>(
		`select o.id, o.number from "order" o join customer c on c.id = o.customer_id where o.organization_id = 'org-shltr' and c.name = 'Riedel B.V.' and o.status = 'scheduled'`,
	);
	for (const name of ["Klant niet aanwezig", "Onderdelen binnen"]) {
		await as(shltr.member, async () =>
			submit(giveOrderStatus, {
				orderId: String(job.id),
				statusId: await statusId(name, "org-shltr"),
				note: "",
			}),
		);
	}
	const history = await as(shltr.customer, () => data(getClientProgress, job.number));
	expect(history.map(({ name }) => name)).toEqual(["Onderdelen binnen"]);
	expect(history[0]).not.toHaveProperty("by");
});

test("an order's step sets off its automations: made, moved, not put back", async () => {
	await add({ name: "New", when: "order:quote", alert: true });
	await add({
		name: "Planned",
		when: "order:scheduled",
		onlyPriorities: ["urgent", "high"],
		onlyTypes: ["repair", "survey"],
		customerIds: [String((await orderIn("scheduled")).customerId)],
		setStatusId: await statusId("Wacht op onderdelen"),
	});
	const { customerId } = await orderIn("scheduled");
	const engineerId = await value<number>(
		"select id from engineer where organization_id = 'org-north' and active = 1",
	);
	await as(north.member, async () => {
		const [urgent, normal] = await db.transaction((tx) =>
			createOrders(
				tx,
				(["urgent", "normal"] as const).map((priority) => ({
					customerId,
					priority,
					type: "survey" as const,
					description: "Opname",
				})),
			),
		);
		for (const { id } of [urgent, normal]) {
			await db.transaction((tx) =>
				transitionOrder(tx, {
					verb: "plan",
					id,
					engineerId,
					day: Temporal.Now.plainDateISO().add({ days: 3 }),
					time: "09:00",
				} as never),
			);
		}
		expect((await runs("New")).map((run) => run.order_id)).toEqual([urgent.id, normal.id]);
		expect((await runs("Planned")).map((run) => run.order_id)).toEqual([urgent.id]);
		// The status it gave sets off no other automation: nobody was mailed about the parts.
		const { history } = await data(getOrderProgress, urgent.number);
		expect(history).toMatchObject([{ name: "Wacht op onderdelen", by: "" }]);
		expect(sent).toEqual([]);
	});
});

test("an order is completed once: voiding its invoice isn't doing the work again", async () => {
	await add({
		name: "Done",
		when: "order:completed",
		toCustomer: true,
		subject: "Klaar: {{order}}",
		body: "Klaar",
	});
	await add({ name: "Billed", when: "order:invoiced", alert: true });
	const job = await orderIn("scheduled");
	const ran = async (name: string) =>
		(await runs(name)).filter((run) => run.order_id === job.id).length;
	await as(north.member, async () => {
		const move = (transition: object) =>
			db.transaction((tx) => transitionOrder(tx, transition as never));
		const invoicing = (verb: string, status: string) =>
			move({ verb, orders: [{ ...job, status }], note: "INV-1" });

		await move({ verb: "set", id: job.id, to: "completed" });
		expect(await ran("Done")).toBe(1);
		await invoicing("invoice", "completed");
		expect(await ran("Billed")).toBe(1);
		await invoicing("uninvoice", "invoiced");
		expect(await value(`select status from "order" where id = ?`, [job.id])).toBe("completed");
		expect(await ran("Done")).toBe(1);

		// Taken up again and finished again: that is work done.
		await move({ verb: "set", id: job.id, to: "in_progress" });
		await move({ verb: "set", id: job.id, to: "completed" });
		expect(await ran("Done")).toBe(2);
	});
	expect(sent.filter(({ subject }) => subject === `Klaar: ${job.number}`)).toHaveLength(2);
});

test("a mail that fails keeps why, and the order's change stands", async () => {
	await add({
		name: "Broken",
		when: `status:${await statusId("Vervolgafspraak nodig")}`,
		address: "broken@mail.example",
		subject: "{{order}}",
		body: "{{note}}",
	});
	const job = await orderIn("scheduled");
	await as(north.member, async () =>
		submit(giveOrderStatus, {
			orderId: String(job.id),
			statusId: await statusId("Vervolgafspraak nodig"),
			note: "",
		}),
	);
	expect(await runs("Broken")).toMatchObject([{ state: "failed", problem: "Mailbox unavailable" }]);
});

test("a date's automation runs once for each order whose day it is", async () => {
	await add({
		name: "Reminder",
		when: "date:scheduledFor",
		days: 1,
		direction: "before",
		toCustomer: true,
		subject: "Morgen: {{order}}",
		body: "{{time}}",
	});
	// Days in the tenant's zone, as the automation counts them; not in the machine's or the database's.
	const today = await asSystem("north", currentDay);
	const run = () => asSystem("north", () => runDates({ today }));
	await run();
	const mailed = sent.length;
	const ran = await runs("Reminder");
	expect(ran.length).toBeGreaterThan(0);
	const planned = await rows<{ at: number }>(
		`select o.scheduled_for at from automation_run r join automation a on a.id = r.automation_id join "order" o on o.id = r.order_id where a.name = 'Reminder'`,
	);
	const days = await asSystem("north", () =>
		planned.map(({ at }) => dayOf(Temporal.Instant.fromEpochMilliseconds(at * 1000)).toString()),
	);
	expect(ran[0]).toMatchObject({ key: "date:" + today.add({ days: 1 }).toString() });
	expect([...new Set(days)]).toEqual([today.add({ days: 1 }).toString()]);
	await run();
	expect(sent).toHaveLength(mailed);
	expect(await runs("Reminder")).toHaveLength(ran.length);
	// A pending reminder for a visit moved to a different day must not go out.
	await rows("update automation_run set state='queued' where order_id=? and key like 'date:%'", [
		ran[0].order_id,
	]);
	await rows(`update "order" set scheduled_for=scheduled_for+604800 where id=?`, [ran[0].order_id]);
	await run();
	expect((await runs("Reminder"))[0].state).toBe("stale");
	expect(sent).toHaveLength(mailed);
});

test("an automation needs something to do, and a text that names what exists", async () => {
	const refused = (fields: Record<string, unknown>) =>
		as(north.owner, async () => (await submit(addAutomation, form(fields))).status);
	expect(await refused({ name: "Nothing" })).toBe(400);
	expect(await refused({ name: "No text", toCustomer: true })).toBe(400);
	expect(await refused({ name: "Typo", toCustomer: true, subject: "{{x}}", body: "a" })).toBe(400);
	expect(await refused({ name: "When", when: "order:never", alert: true })).toBe(400);
});

test("managers keep the statuses; one in use stays", async () => {
	expect((await as(north.member, () => call(getAutomationSettings))).status).toBe(403);
	const status = { name: "wacht op ONDERDELEN", tone: "info", active: true };
	await as(north.owner, async () => {
		expect((await submit(addStatus, status)).status).toBe(400);
		expect((await submit(addStatus, { ...status, name: "Garantie" })).status).toBe(200);
		const row = (await data(getAutomationSettings)).statuses.find((r) => r.name === "Garantie")!;
		const change = {
			id: String(row.id),
			version: String(row.version),
			name: row.name,
			tone: "info",
			active: false,
		};
		expect(await submit(editStatus, change)).toMatchObject({ status: 200 });
		expect(await submit(editStatus, { ...change, active: true })).toMatchObject({
			status: 400,
			issues: [{ path: ["version"] }],
		});
		expect((await submit(deleteStatus, { id: await statusId("Garantie") })).status).toBe(200);
		expect((await submit(deleteStatus, { id: await statusId("Wacht op onderdelen") })).status).toBe(
			400,
		);
	});
});

test("another tenant reaches none of it", async () => {
	const job = await orderIn("scheduled");
	const id = await statusId("Wacht op onderdelen");
	const own = await orderIn("scheduled", "org-shltr");
	await as(shltr.owner, async () => {
		// Its number is an order's of theirs too.
		expect(await data(getOrderProgress, job.number)).toMatchObject({ history: [] });
		expect((await submit(editStatus, { id, name: "X", tone: "info" })).status).toBe(404);
		expect(
			(await submit(giveOrderStatus, { orderId: String(own.id), statusId: id, note: "" })).status,
		).toBe(404);
		expect(
			(await submit(giveOrderStatus, { orderId: String(job.id), statusId: id, note: "" })).status,
		).toBe(404);
		expect(
			(await submit(addAutomation, form({ name: "X", when: `status:${id}`, alert: true }))).status,
		).toBe(404);
	});
	expect((await as(south.owner, () => call(getAutomationSettings))).status).toBe(404);
	await withoutModule("north", "automations", async () =>
		expect((await as(north.owner, () => call(getAutomationSettings))).status).toBe(404),
	);
});

test("a private status and note stay out of customer templates and delivery is not confirmed early", async () => {
	const status = await statusId("Klant niet aanwezig");
	await add({
		name: "Privacy",
		when: "status:" + status,
		toCustomer: true,
		subject: "{{order}}",
		body: "{{status}} {{note}}",
	});
	const job = await orderIn("scheduled");
	let during;
	observed.mockImplementationOnce(async () => {
		during = await runs("Privacy");
	});
	await as(north.member, () =>
		submit(giveOrderStatus, { orderId: String(job.id), statusId: status, note: "Never disclose" }),
	);
	expect(sent).toHaveLength(1);
	expect(sent[0].text).not.toMatch(/Never disclose|Klant niet aanwezig/);
	expect(during).toMatchObject([{ state: "failed", problem: expect.any(String) }]);
	expect(await runs("Privacy")).toMatchObject([{ state: "done", problem: null }]);
});

test("a partner copy can raise an office alert without mailing the sender's customer", async () => {
	await add({
		name: "Incoming",
		when: "order:awaiting_acceptance",
		toCustomer: true,
		alert: true,
		subject: "{{order}}",
		body: "{{description}}",
	});
	const { customerId } = await orderIn("scheduled");
	await asSystem("north", () =>
		db.transaction((tx) =>
			requestExternalOrder(
				tx,
				{ customerId, type: "repair", description: "Shared work" },
				"Partner",
			),
		),
	);
	expect(sent).toHaveLength(0);
	expect(await runs("Incoming")).toMatchObject([
		{ state: "failed", problem: "There was nobody to mail." },
	]);
});

test("every filter group must match, even on a newly created order", async () => {
	const ids = await rows<{ id: number }>(
		"select id from customer where organization_id='org-north' order by id limit 3",
	);
	const foreign = await value<number>(
		"select id from customer where organization_id='org-south' limit 1",
	);
	const name = "Selected";
	const fields = {
		name,
		when: "order:quote",
		alert: true,
		onlyTypes: ["repair", "survey"],
		onlyPriorities: ["urgent", "normal"],
		customerIds: ids.slice(0, 2).map((c) => String(c.id)),
	};
	expect(
		(
			await as(north.owner, () =>
				submit(addAutomation, form({ ...fields, customerIds: [String(foreign)] })),
			)
		).status,
	).toBe(404);
	await add(fields);
	const created = await as(north.member, () =>
		db.transaction((tx) =>
			createOrders(tx, [
				{ customerId: ids[0].id, type: "repair", priority: "urgent", description: "A" },
				{ customerId: ids[1].id, type: "survey", priority: "normal", description: "B" },
				{ customerId: ids[0].id, type: "repair", priority: "low", description: "C" },
				{ customerId: ids[1].id, type: "maintenance", priority: "normal", description: "D" },
				{ customerId: ids[2].id, type: "repair", priority: "urgent", description: "E" },
			]),
		),
	);
	expect((await runs(name)).map((r) => r.order_id)).toEqual(created.slice(0, 2).map((o) => o.id));
});

test("both forms refuse fractional days", async () => {
	const fields = form({ name: "Fraction", when: "date:scheduledFor", days: 1.5, alert: true });
	await as(north.owner, async () => {
		expect((await submit(addAutomation, fields)).status).toBe(400);
		const { automations } = await data(getAutomationSettings);
		expect(
			(await submit(editAutomation, { ...fields, id: String(automations[0].id) })).status,
		).toBe(400);
	});
});

test("an alert with draft text succeeds, but a mailing needs a transport", async () => {
	const status = await statusId("Onderdelen binnen");
	const fields = { when: "status:" + status, subject: "Draft", body: "Draft body", alert: true };
	await add({ ...fields, name: "Draft" });
	await add({ ...fields, name: "Offline", address: "offline@mail.example" });
	const job = await orderIn("scheduled");
	await as(north.member, () =>
		submit(giveOrderStatus, { orderId: String(job.id), statusId: status, note: "" }),
	);
	const { automations } = await as(north.owner, () => data(getAutomationSettings));
	expect(automations.find((rule) => rule.name === "Draft")).toMatchObject({
		mail: null,
		draft: { subject: "Draft", body: "Draft body" },
	});
	expect(await runs("Draft")).toMatchObject([{ state: "done", problem: null }]);
	expect(await runs("Offline")).toMatchObject([
		{ state: "failed", problem: "Mail transport unavailable" },
	]);
	expect(sent).toEqual([]);
});

const recover = () => asSystem("north", () => runDates({ today: currentDay() }));

test.each(["address", "customer", "priority", "legacy", "unchanged"])(
	"recovery checks a queued event after %s",
	async (change) => {
		const name = "Recovery " + change;
		await as(north.owner, () => submit(addStatus, { name, tone: "info", active: true }));
		const status = await statusId(name);
		const fields = {
			name,
			when: "status:" + status,
			onlyPriorities: ["urgent"],
			address: "original@mail.example",
			subject: "Order",
			body: "{{note}}",
			alert: true,
			setStatusId: await statusId("Onderdelen binnen"),
		};
		await add(fields);
		const { customerId } = await orderIn("scheduled");
		const [job] = await as(north.member, () =>
			db.transaction((tx) =>
				createOrders(tx, [{ customerId, priority: "urgent", type: "repair", description: name }]),
			),
		);
		// Simulate a stop after commit, before the queued callback runs.
		await as(north.member, () =>
			pendingCallbacks.run([], () =>
				giveInOffice(job.id, { statusId: Number(status), note: "Private" }),
			),
		);
		expect(await runs(name)).toMatchObject([{ state: "queued" }]);
		if (change === "address") {
			const id = await value<number>("select id from automation where name=?", [name]);
			const version = await versionOf(north.owner, "automation", id);
			expect(
				(
					await as(north.owner, () =>
						submit(
							editAutomation,
							form({ ...fields, version, id: String(id), address: "other@mail.example" }),
						),
					)
				).status,
			).toBe(200);
			expect(
				await as(north.owner, () =>
					submit(editAutomation, form({ ...fields, version, id: String(id) })),
				),
			).toMatchObject({ status: 400, issues: [{ path: ["version"] }] });
		}
		if (change === "customer")
			await rows(
				`update "order" set customer_id=(select id from customer where organization_id='org-north' and id<>? limit 1) where id=?`,
				[customerId, job.id],
			);
		if (change === "priority") await rows(`update "order" set priority='low' where id=?`, [job.id]);
		if (change === "legacy")
			await rows("update automation_run set snapshot=null where order_id=? and state='queued'", [
				job.id,
			]);
		await recover();
		await recover();
		const valid = change === "unchanged";
		expect(await runs(name)).toMatchObject([
			{ state: valid ? "done" : "stale", problem: valid ? null : expect.any(String) },
		]);
		expect(sent.map((mail) => mail.to)).toEqual(valid ? ["original@mail.example"] : []);
		expect(
			await value("select count(*) from order_progress where order_id=? and user_id is null", [
				job.id,
			]),
		).toBe(Number(valid));
		expect(
			await value(
				"select count(*) from activity where action='alerted' and parent_id=? and subject_label=?",
				[String(job.id), name],
			),
		).toBe(Number(valid));
	},
);
