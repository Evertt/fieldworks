/**
 * A job of several days on the seeded demo database: planned with a last day, it's on the board, in
 * the engineers' portal and on the planner's phone on each of them, for a colleague on the days they
 * have; it moves in one piece, and South can't touch it.
 */
import { beforeAll, expect, test } from "vite-plus/test";

import { dayOf, getTimeZone } from "#lib/dates.ts";
import { setOrderDays } from "#lib/orders/detail/colleagues.remote.ts";
import { getOrder, setOrderColleagues } from "#lib/orders/remotes.ts";
import { engineerAvailability } from "#lib/orders/server/index.ts";
import { groupByCell } from "#modules/schedule/board/board.ts";
import {
	arrangeVisits,
	getSchedule,
	moveOrder,
	scheduleOrder,
} from "#modules/schedule/schedule.remote.ts";
import { getMyOrder, getMyWork } from "#routes/(field)/my/portal.remote.ts";
import { groupByDay } from "#routes/(field)/my/work.ts";
import { getPlannerDay, getPlannerMonth } from "#routes/(planner)/planner/planner.remote.ts";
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
const setDays = (actor: typeof north.member, from: Temporal.PlainDate, until: Temporal.PlainDate) =>
	as(actor, () =>
		submit(setOrderDays, {
			id: String(job.id),
			days: [{ engineerId: String(me), from: from.toString(), until: until.toString() }],
		}),
	);
/** The days `engineerId` has it on the board of `on`'s week. */
const onBoard = async (engineerId: number, on = mon) => {
	const { orders } = await as(north.member, () => data(getSchedule, on.toString()));
	const cells = groupByCell(
		orders.filter((one) => one.id === job.id),
		[me, lead],
	);
	return [...cells.keys()]
		.filter((key) => key.startsWith(`${engineerId}/`))
		.map((key) => key.split("/")[1]);
};

test("a last day before the first is refused, and one after it ends the job there", async () => {
	expect((await plan(tue, mon.toString())).status).toBe(400);
	expect(await plan(mon, wed.toString())).toMatchObject({ status: 200 });
	const { order } = await as(north.member, () => data(getOrder, job.number));
	const until = order.scheduledUntil!.toZonedDateTimeISO(getTimeZone());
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
			on.toZonedDateTime({ timeZone: getTimeZone(), plainTime: time }).toInstant();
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
	const nine = tue.toZonedDateTime({ timeZone: getTimeZone(), plainTime: "09:00" });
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
	const cells = groupByCell(orders, [me, lead], stops);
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
