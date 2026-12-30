/**
 * A job of several days on the seeded demo database: planned with a last day, it's on the board, in
 * the engineers' portal and on the planner's phone on each of them, for a colleague on the days they
 * have; it moves in one piece, and South can't touch it.
 */
import { and, eq } from "drizzle-orm";
import { beforeAll, expect, test } from "vite-plus/test";

import { periodOf, summarizeSites } from "#lib/customers/server/site-summary.ts";
import { dayOf } from "#lib/dates.ts";
import { getEngineer } from "#lib/engineers/remotes.ts";
import { getOrder, setOrderColleagues, setOrderDays } from "#lib/orders/remotes.ts";
import { engineerAvailability, plannedIn } from "#lib/orders/server/index.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { groupByCell } from "#modules/schedule/board/board.ts";
import {
	arrangeVisits,
	getSchedule,
	moveOrder,
	scheduleOrder,
} from "#modules/schedule/schedule.remote.ts";
import { getPortalCalendar } from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import { getMyOrder, getMyWork } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { groupByDay } from "#routes/(mobile)/(engineer)/my/work.ts";
import {
	getPlannerDay,
	getPlannerMonth,
} from "#routes/(mobile)/(planner)/planner/planner.remote.ts";
import {
	as,
	call,
	data,
	north,
	rows,
	south,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";
import { day } from "#unit/temporal-support.ts";

/** The time zone the harness makes its requests in, wherever the tests run. */
const zone = "Europe/Amsterdam";

// Far from the seeded orders: Monday to Wednesday.
const [mon, tue, wed, thu] = [18, 19, 20, 21].map((date) => day(`2038-01-${date}`));

let me: number;
let lead: number;
let job: { id: number; number: string };

beforeAll(async () => {
	me = await value<number>(
		"select e.id from engineer e join user u on u.id = e.user_id where e.organization_id = 'org-north' and u.email = ?",
		[north.engineer.email],
	);
	lead = await value<number>(
		"select id from engineer where organization_id = 'org-north' and active = 1 and id <> ? limit 1",
		[me],
	);
	[job] = await rows(
		`select id, number from "order" where organization_id = 'org-north' and status = 'scheduled'
		 and id not in (select order_id from order_request) order by id limit 1`,
	);
	await rows("delete from order_colleague where order_id = ?", [job.id]);
	await rows(`update "order" set scheduled_until = null where id = ?`, [job.id]);
});

const plan = async (from: Temporal.PlainDate, until: string) => {
	const { order } = await as(north.member, () => data(getOrder, job.number));
	return as(north.member, () =>
		submit(scheduleOrder, {
			id: String(job.id),
			version: String(order.version),
			engineerId: String(lead),
			day: from.toString(),
			time: "08:00",
			until,
		}),
	);
};
/** The version of the order that its page shows the office. */
const shownVersion = async () =>
	String((await as(north.member, () => data(getOrder, job.number))).order.version);
const setDays = async (
	actor: typeof north.member,
	from: Temporal.PlainDate,
	until: Temporal.PlainDate,
	version?: string,
) => {
	const shown = version ?? (await shownVersion());
	return as(actor, () =>
		submit(setOrderDays, {
			id: String(job.id),
			version: shown,
			days: [{ engineerId: String(me), from: from.toString(), until: until.toString() }],
		}),
	);
};
/** The days `engineerId` has it on the board of `on`'s week. */
const onBoard = async (engineerId: number, on = mon) => {
	const { orders } = await as(north.member, () => data(getSchedule, on.toString()));
	const cells = groupByCell(
		orders.filter((one) => one.id === job.id),
		[me, lead],
		{ from: on, until: on.add({ days: 6 }) },
	);
	return [...cells.keys()]
		.filter((key) => key.startsWith(`${engineerId}/`))
		.map((key) => key.split("/")[1]);
};

test("a last day before the first is refused, and one after it ends the job there", async () => {
	expect((await plan(tue, mon.toString())).status).toBe(400);
	expect(await plan(mon, wed.toString())).toMatchObject({ status: 200 });
	const { order } = await as(north.member, () => data(getOrder, job.number));
	const until = order.scheduledUntil!.toZonedDateTimeISO(zone);
	expect(until.toPlainDateTime().toString()).toBe("2038-01-20T17:00:00");
	expect(await onBoard(lead)).toEqual([mon, tue, wed].map(String));
});

test("a colleague has it on their own days: the board, their portal, the phone, and what's free", async () => {
	await as(north.member, () =>
		submit(setOrderColleagues, { id: String(job.id), engineerIds: [String(me)] }),
	);
	expect(await onBoard(me)).toHaveLength(3);
	expect((await setDays(north.member, wed, thu)).status).toBe(400);
	expect((await setDays(south.member, tue, tue)).status).toBe(404);
	expect(await setDays(north.member, tue, tue)).toMatchObject({ status: 200 });
	expect(await onBoard(me)).toEqual([tue.toString()]);
	expect(await onBoard(lead)).toHaveLength(3);

	const { open } = await as(north.engineer, () => data(getMyWork));
	const mine = groupByDay(open, mon).filter((group) => group.orders.some((o) => o.id === job.id));
	expect(mine.map((group) => String(group.day))).toEqual([tue.toString()]);
	// The day after their last it's left over, though the job goes on.
	expect(
		groupByDay(open, wed).find((group) => group.orders.some((o) => o.id === job.id))?.day,
	).toBeNull();
	expect(await as(north.engineer, () => data(getMyOrder, job.number))).toMatchObject({
		workerDays: { fromDay: 1, untilDay: 1 },
	});

	const phone = async (on: Temporal.PlainDate) =>
		(await as(north.member, () => data(getPlannerDay, on.toString())))
			.filter((one) => one.id === job.id)
			.map((one) => one.engineerId);
	expect(await phone(mon)).toEqual([lead]);
	expect(new Set(await phone(tue))).toEqual(new Set([lead, me]));
	expect(await phone(thu)).toEqual([]);
	const month = await as(north.member, () => data(getPlannerMonth, mon.toString()));
	expect(month.map(({ on }) => on)).toEqual([mon, tue, wed].map(String));

	const free = await as(north.member, async () => {
		const at = (on: Temporal.PlainDate, time: string) =>
			on.toZonedDateTime({ timeZone: zone, plainTime: time }).toInstant();
		const check = await engineerAvailability({
			from: at(mon, "00:00"),
			until: at(thu, "00:00"),
			engineerIds: [me, lead],
		});
		return [mon, tue, wed].map((on) =>
			[me, lead].map((id) => !check(id, at(on, "10:00"), at(on, "12:00")).busy),
		);
	});
	expect(free).toEqual([
		[true, false],
		[false, false],
		[true, false],
	]);
});

test("each day has a sequence of its own", async () => {
	const [other] = await rows<{ id: number }>(
		`select id from "order" where organization_id = 'org-north' and status = 'scheduled' and id <> ? limit 1`,
		[job.id],
	);
	const nine = tue.toZonedDateTime({ timeZone: zone, plainTime: "09:00" });
	await rows(
		`update "order" set engineer_id = ?, scheduled_for = ?, scheduled_until = ? where id = ?`,
		[lead, nine.epochMilliseconds / 1000, nine.add({ days: 1 }).epochMilliseconds / 1000, other.id],
	);
	const arrange = (on: Temporal.PlainDate, before: number[], after: number[]) =>
		as(north.member, () =>
			submit(arrangeVisits, {
				engineerId: String(lead),
				day: on.toString(),
				stops: before.map((id, i) => ({ before: String(id), after: String(after[i]) })),
			}),
		);
	expect(await arrange(tue, [job.id, other.id], [other.id, job.id])).toMatchObject({ status: 200 });
	expect(await arrange(wed, [job.id, other.id], [job.id, other.id])).toMatchObject({ status: 200 });
	const { orders, stops } = await as(north.member, () => data(getSchedule, mon.toString()));
	const cells = groupByCell(orders, [me, lead], { from: mon, until: mon.add({ days: 6 }) }, stops);
	const on = (each: Temporal.PlainDate) =>
		cells.get(`${lead}/${each.toString()}`)?.map((one) => one.id);
	expect(on(tue)).toEqual([other.id, job.id]);
	expect(on(wed)).toEqual([job.id, other.id]);
});

test("moved, it keeps its length and everyone's days; planned without a last day, it takes one", async () => {
	const next = mon.add({ days: 7 });
	const move = { id: job.id, engineerId: lead, day: next.toString(), time: "08:00" };
	expect(await as(north.member, () => call(moveOrder, move))).toMatchObject({ status: 200 });
	expect(await onBoard(lead, next)).toEqual([0, 1, 2].map((days) => String(next.add({ days }))));
	expect(await onBoard(me, next)).toEqual([String(next.add({ days: 1 }))]);
	expect(await plan(next, "")).toMatchObject({ status: 200 });
	const { order } = await as(north.member, () => data(getOrder, job.number));
	expect([dayOf(order.scheduledFor!), order.scheduledUntil]).toEqual([next, null]);
	expect(await onBoard(me, next)).toEqual([next.toString()]);
});

test("the other readers have it on its later days: the office's list, the engineer, the customer", async () => {
	const start = mon.add({ days: 14 });
	const second = start.add({ days: 1 }).toString();
	expect(await plan(start, start.add({ days: 2 }).toString())).toMatchObject({ status: 200 });
	const listed = (on: string) =>
		as(north.member, () =>
			db
				.select({ id: order.id })
				.from(order)
				.where(and(inTenant(order), plannedIn([{ from: on, to: on }]), eq(order.id, job.id))),
		);
	expect(await listed(second)).toHaveLength(1);
	expect(await listed(start.add({ days: 3 }).toString())).toHaveLength(0);

	const [contact] = await rows<{ customerId: number }>(
		`select c.customer_id as customerId from portal_contact c join user u on u.id = c.user_id where u.email = ?`,
		[north.customer.email],
	);
	const [theirs] = await rows<{ id: number; number: string }>(
		`select id, number from "order" where organization_id = 'org-north' and customer_id = ? limit 1`,
		[contact.customerId],
	);
	const eight = start.toZonedDateTime({ timeZone: zone, plainTime: "08:00" });
	await rows(
		`update "order" set status = 'scheduled', scheduled_for = ?, scheduled_until = ? where id = ?`,
		[eight.epochMilliseconds / 1000, eight.add({ days: 2 }).epochMilliseconds / 1000, theirs.id],
	);
	const calendar = await as(north.customer, () => data(getPortalCalendar, second));
	expect(JSON.stringify(calendar)).toContain(theirs.number);
});

test("one that goes on today counts as today's: for a colleague, and at its site", async () => {
	const today = Temporal.Now.plainDateISO(zone);
	const [here] = await rows<{ id: number; siteId: number }>(
		`select o.id, e.site_id as siteId from "order" o join order_unit u on u.order_id = o.id
		 join equipment e on e.id = u.equipment_id where o.organization_id = 'org-north' and o.id <> ?
		 and o.engineer_id = ? and e.site_id is not null limit 1`,
		[job.id, lead],
	);
	const counts = () =>
		as(north.member, async () => {
			const sites = await summarizeSites({
				siteIds: [here.siteId],
				period: periodOf({}),
				today,
				units: false,
			});
			const figures = sites.figures.get(here.siteId) ?? [];
			return {
				mine: (await data(getEngineer, String(me))).counts.today,
				site: figures.find((one) => one.id === "core.scheduledToday")?.value ?? 0,
			};
		});
	const at = (day: Temporal.PlainDate) =>
		day.toZonedDateTime({ timeZone: zone, plainTime: "09:00" }).epochMilliseconds / 1000;
	const put = (from: Temporal.PlainDate, until: Temporal.PlainDate) =>
		rows(
			`update "order" set status = 'scheduled', scheduled_for = ?, scheduled_until = ? where id = ?`,
			[at(from), at(until), here.id],
		);
	await rows("delete from order_colleague where order_id = ?", [here.id]);
	await rows(
		"insert into order_colleague (organization_id, order_id, engineer_id) values ('org-north', ?, ?)",
		[here.id, me],
	);
	await put(today.add({ days: 30 }), today.add({ days: 31 }));
	const before = await counts();
	await put(today.subtract({ days: 1 }), today.add({ days: 1 }));
	expect(await counts()).toEqual({ mine: before.mine + 1, site: before.site + 1 });
});

test("a year too far is refused, and so are days set from an order that changed since", async () => {
	expect((await plan(mon, "9999-01-20")).status).toBe(400);
	const stale = await shownVersion();
	expect(await plan(mon, wed.toString())).toMatchObject({ status: 200 });
	expect((await setDays(north.member, tue, tue, stale)).status).not.toBe(200);
	expect(await setDays(north.member, tue, tue)).toMatchObject({ status: 200 });
});

test("a colleague who comes back works on it every day again", async () => {
	const colleagues = (engineerIds: string[]) =>
		as(north.member, () => submit(setOrderColleagues, { id: String(job.id), engineerIds }));
	expect(await onBoard(me)).toEqual([tue.toString()]);
	// Saved as they were: nothing changes.
	await colleagues([String(me)]);
	expect(await onBoard(me)).toEqual([tue.toString()]);
	await colleagues([]);
	expect(await onBoard(me)).toEqual([]);
	await colleagues([String(me)]);
	expect(await onBoard(me)).toHaveLength(3);
});

test("swapping the days of two engineers with the same name is a change like any other", async () => {
	await rows("update engineer set name = 'Jan' where id in (?, ?)", [me, lead]);
	const swap = async (first: number, last: number) => {
		const version = await shownVersion();
		return as(north.member, () =>
			submit(setOrderDays, {
				id: String(job.id),
				version,
				days: [
					{ engineerId: String(first), from: mon.toString(), until: mon.toString() },
					{ engineerId: String(last), from: wed.toString(), until: wed.toString() },
				],
			}),
		);
	};
	const logged = () =>
		value<number>(
			`select count(*) from activity where subject_type = 'order' and changes like '%workerDays%'`,
		);
	expect(await swap(me, lead)).toMatchObject({ status: 200 });
	const before = await logged();
	expect(await swap(lead, me)).toMatchObject({ status: 200 });
	expect(await logged()).toBe(before + 1);
	expect(await onBoard(lead)).toEqual([mon.toString()]);
	expect(await onBoard(me)).toEqual([wed.toString()]);
});
