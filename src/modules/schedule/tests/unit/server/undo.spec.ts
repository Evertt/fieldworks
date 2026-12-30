/**
 * Undo of planning an order, from the board (`moveOrder`) and its dialog (`scheduleOrder`): the
 * order's status, engineer, date and stock come back together and nobody is mailed; what offers no
 * Undo (a move to where the order already is, a reported order), and what refuses one. What the
 * engine does for every operation is `src/tests/unit/lib/server/undo/undo.spec.ts`'s.
 */
import { afterEach, beforeAll, expect, test, vi } from "vite-plus/test";

import { moduleIds } from "#lib/modules/ids.ts";
import * as mail from "#lib/orders/server/reporter-mail.ts";
import { moveOrder, scheduleOrder } from "#modules/schedule/schedule.remote.ts";
import { setOut } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { undo } from "#routes/office/undo.remote.ts";
import { versionOf } from "#unit/lib/server/activity/version.test-support.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	south,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";
import { tenantDump } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
const timeZone = "Europe/Amsterdam";
/** Epoch seconds of a moment on the board, as stored. */
const at = (day: string, time: string) =>
	Temporal.PlainDate.from(day).toZonedDateTime({ timeZone, plainTime: time }).epochMilliseconds /
	1000;

let erik: number;
let colleague: number;
let next = 81000;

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
	colleague = await value<number>(
		"select min(id) from engineer where organization_id=? and active=1 and id<>?",
		[org, erik],
	);
});

afterEach(() => {
	vi.restoreAllMocks();
});

interface Placed {
	status?: string;
	engineerId?: number | null;
	scheduledFor?: number | null;
}

/** An order with two materials, which it holds from stock unless it's a quote. */
async function fixture({ status = "quote", engineerId = null, scheduledFor = null }: Placed = {}) {
	const number = `ORD-2026-${next++}`;
	const id = await value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description,engineer_id,scheduled_for)
		 select organization_id,?,id,'repair',?,'normal','Undo test',?,? from customer
		 where organization_id=? limit 1 returning id`,
		[number, status, engineerId, scheduledFor, org],
	);
	const lines = await rows<{ material_id: number }>(
		`insert into order_line(organization_id,order_id,material_id,quantity,unit_price)
		 select ?,?,id,1,unit_price from material where organization_id=? and stock>=1
		 order by stock desc limit 2 returning material_id`,
		[org, id, org],
	);
	expect(lines).toHaveLength(2);
	if (status !== "quote") {
		await rows(
			`insert into stock_movement(organization_id,material_id,order_id,kind,quantity)
			 select organization_id,material_id,order_id,'consumption',-quantity from order_line where organization_id=? and order_id=?`,
			[org, id],
		);
		await rows(
			`update material set stock=stock-1 where organization_id=?
			 and id in (select material_id from order_line where organization_id=? and order_id=?)`,
			[org, org, id],
		);
	}
	return { id, number };
}

const report = (id: number) =>
	rows("insert into order_request(organization_id,order_id,reporter_name) values(?,?,'Reporter')", [
		org,
		id,
	]);
const move = (id: number, engineerId: number | null, day = "2026-11-03", time = "09:00") =>
	as(north.member, () => data(moveOrder, { id, engineerId, day, time }));
const back = (token: string) => as(north.member, () => call(undo, { token }));
const stored = async (id: number) =>
	(
		await rows(
			`select status, engineer_id as engineerId, scheduled_for as scheduledFor from "order" where organization_id=? and id=?`,
			[org, id],
		)
	)[0];
const held = (id: number) =>
	value(
		"select -coalesce(sum(quantity),0) from stock_movement where organization_id=? and order_id=?",
		[org, id],
	);
const entries = (id: number) =>
	value(
		"select count(*) from activity where organization_id=? and subject_type='order' and subject_id=?",
		[org, String(id)],
	);
// The ledger keeps what was taken and given back; `held()` has its sum.
const dump = () => tenantDump(org, { except: ["stock_movement"] });

test("a planned quote is a quote again, without an engineer, a date or stock, and nobody is mailed", async () => {
	const { id } = await fixture();
	const before = await dump();
	const planned = await move(id, erik);
	expect(await stored(id)).toEqual({
		status: "scheduled",
		engineerId: erik,
		scheduledFor: at("2026-11-03", "09:00"),
	});
	expect(await held(id)).toBe(2);
	expect(planned).toMatchObject({ changed: true, undo: { records: 1 } });

	const tell = vi.spyOn(mail, "tellReporter");
	expect(await back(planned.undo!.token)).toMatchObject({ status: 200, data: { done: 1 } });
	expect(tell).not.toHaveBeenCalled();
	expect(await stored(id)).toEqual({ status: "quote", engineerId: null, scheduledFor: null });
	expect(await held(id)).toBe(0);
	expect(await dump()).toEqual(before);
});

test("a move to another engineer and time comes back, keeping its stock", async () => {
	const was = {
		status: "scheduled",
		engineerId: colleague,
		scheduledFor: at("2026-11-02", "13:30"),
	};
	const { id } = await fixture(was);
	await rows('update "order" set scheduled_until = scheduled_for + 5400 where id = ?', [id]);
	const before = await tenantDump(org);
	const moved = await move(id, erik, "2026-11-05", "08:15");
	expect(await value('select scheduled_until from "order" where id=?', [id])).toBe(
		at("2026-11-05", "09:45"),
	);
	expect(await stored(id)).toEqual({
		status: "scheduled",
		engineerId: erik,
		scheduledFor: at("2026-11-05", "08:15"),
	});
	expect(await back(moved.undo!.token)).toMatchObject({ status: 200, data: { done: 1 } });
	expect(await stored(id)).toEqual(was);
	expect(await held(id)).toBe(2);
	expect(await tenantDump(org)).toEqual(before);
});

test("the dialog offers the same Undo", async () => {
	const { id } = await fixture();
	const version = await versionOf(north.member, "order", id);
	const planned = await as(north.member, () =>
		submit(scheduleOrder, {
			version,
			id: String(id),
			engineerId: String(erik),
			day: "2026-11-03",
			time: "13:30",
		}),
	);
	expect(planned).toMatchObject({ status: 200, data: { changed: true, undo: { records: 1 } } });
	expect(await back(planned.data!.undo!.token)).toMatchObject({ status: 200, data: { done: 1 } });
	expect(await stored(id)).toEqual({ status: "quote", engineerId: null, scheduledFor: null });
});

test("a move after which the engineer set out can't be undone", async () => {
	const { id } = await fixture({
		status: "scheduled",
		engineerId: colleague,
		scheduledFor: at("2026-11-02", "13:30"),
	});
	const moved = await move(id, erik);
	expect(await as(north.engineer, () => submit(setOut, { id: String(id) }))).toMatchObject({
		status: 200,
	});
	expect(await back(moved.undo!.token)).toMatchObject({
		status: 400,
		message: "Changed by Erik Visser since",
	});
	expect(await stored(id)).toEqual({
		status: "on_the_way",
		engineerId: erik,
		scheduledFor: at("2026-11-03", "09:00"),
	});
});

test.each([
	{ what: "scheduled", status: "scheduled", engineer: true },
	{ what: "scheduled, without an engineer", status: "scheduled", engineer: false },
	{ what: "a quote with a date but no engineer", status: "quote", engineer: false },
])("dropped where it was ($what), an order changes, logs and offers nothing", async (each) => {
	const engineerId = each.engineer ? erik : null;
	// Stored to the second: the board shows and sends the minute.
	const scheduledFor = at("2026-11-03", "09:00") + 20;
	const { id } = await fixture({ status: each.status, engineerId, scheduledFor });
	const [before, logged] = [await tenantDump(org), await entries(id)];
	expect(await move(id, engineerId)).toEqual({ changed: false });
	expect(await tenantDump(org)).toEqual(before);
	expect(await entries(id)).toBe(logged);
});

test("a quote that already has its engineer and date is still scheduled, and comes back", async () => {
	const was = { status: "quote", engineerId: erik, scheduledFor: at("2026-11-03", "09:00") };
	const { id } = await fixture(was);
	const planned = await move(id, erik);
	expect(await stored(id)).toEqual({ ...was, status: "scheduled" });
	expect(await back(planned.undo!.token)).toMatchObject({ status: 200 });
	expect(await stored(id)).toEqual(was);
	expect(await held(id)).toBe(0);
});

test("an order that isn't open is refused, also where it already is", async () => {
	const { id } = await fixture({
		status: "completed",
		engineerId: erik,
		scheduledFor: at("2026-11-03", "09:00"),
	});
	expect(
		await as(north.member, () =>
			call(moveOrder, { id, engineerId: erik, day: "2026-11-03", time: "09:00" }),
		),
	).toMatchObject({ status: 400, message: "Only open orders can be scheduled" });
});

test("a reported order is planned, offers nothing and says why", async () => {
	const { id } = await fixture();
	await report(id);
	const tell = vi.spyOn(mail, "tellReporter");
	expect(await move(id, erik)).toEqual({ changed: true, final: "customer_told" });
	expect(tell).toHaveBeenCalledExactlyOnceWith(id, "planned");
	expect(await stored(id)).toMatchObject({ status: "scheduled", engineerId: erik });
	expect(
		await value("select count(*) from undo_step where organization_id=? and subject_id=?", [
			org,
			id,
		]),
	).toBe(0);
});

test("a reported order that only gets another engineer can go back, and nobody is mailed", async () => {
	const was = {
		status: "scheduled",
		engineerId: colleague,
		scheduledFor: at("2026-11-03", "09:00"),
	};
	const { id } = await fixture(was);
	await report(id);
	const tell = vi.spyOn(mail, "tellReporter");
	const moved = await move(id, erik);
	expect(moved).toMatchObject({ changed: true, undo: { records: 1 } });
	expect(moved.final).toBeUndefined();
	expect(await stored(id)).toEqual({ ...was, engineerId: erik });
	expect(await back(moved.undo!.token)).toMatchObject({ status: 200, data: { done: 1 } });
	expect(await stored(id)).toEqual(was);
	expect(tell).not.toHaveBeenCalled();
});

// Asked for another engineer only, but the customer is mailed.
test.each([
	{ what: "a quote becomes scheduled", status: "quote", seconds: 0 },
	{ what: "the appointment loses its seconds", status: "scheduled", seconds: 20 },
])("a reported order's new engineer is final when $what", async ({ status, seconds }) => {
	const scheduledFor = at("2026-11-03", "09:00");
	const { id } = await fixture({ status, scheduledFor: scheduledFor + seconds });
	await report(id);
	const tell = vi.spyOn(mail, "tellReporter");
	expect(await move(id, erik)).toEqual({ changed: true, final: "customer_told" });
	expect(tell).toHaveBeenCalledExactlyOnceWith(id, "planned");
	expect(await stored(id)).toEqual({ status: "scheduled", engineerId: erik, scheduledFor });
});

test("South can't undo North's move", async () => {
	const { id } = await fixture();
	const moved = await move(id, erik);
	const before = await stored(id);
	expect(await as(south.owner, () => call(undo, { token: moved.undo!.token }))).toMatchObject({
		status: 400,
	});
	expect(await stored(id)).toEqual(before);
});
