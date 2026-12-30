import { beforeAll, expect, test } from "vite-plus/test";

import { currentDay, startOfDay } from "#lib/dates.ts";
import { getMyOrder } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import {
	as,
	data,
	north,
	organizationId,
	rows,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const actor = north.engineer;
const org = organizationId("north");
let user: string;
let engineer: number;
let job: { id: number; number: string };
let next: { id: number; name: string };
let day: Temporal.PlainDate;
let noon: number;
const read = () => as(actor, () => data(getMyOrder, job.number));

beforeAll(async () => {
	user = await value("select id from user where email=?", [actor.email]);
	engineer = await value("select id from engineer where user_id=? and organization_id=?", [
		user,
		org,
	]);
	[job] = await rows<typeof job>(
		`select id, number from "order" where engineer_id=? and status='in_progress' limit 1`,
		[engineer],
	);
	[next] = await rows<typeof next>(
		`select o.id,c.name from "order" o join customer c on o.customer_id=c.id where o.engineer_id=? and o.status='scheduled' limit 1`,
		[engineer],
	);
	day = await as(actor, async () => currentDay());
	noon = await as(actor, async () => startOfDay(day).add({ hours: 12 }).epochMilliseconds / 1000);
	await rows(
		`update "order" set scheduled_for=?,scheduled_until=null,completed_at=null where engineer_id=?`,
		[noon + 86400, engineer],
	);
	await rows(`update "order" set scheduled_for=? where id=?`, [noon, job.id]);
	await rows(`update "order" set scheduled_for=? where id=?`, [noon + 3600, next.id]);
});

test("uses my route order, worker days and assignments, also without Schedule", async () => {
	expect((await read()).travelDay).toMatchObject({ nextCustomer: next.name, onlyVisit: false });
	await rows(
		"insert into schedule_stop(organization_id,engineer_id,order_id,day,position) values(?,?,?,?,1)",
		[org, engineer, next.id, day.toString()],
	);
	expect((await read()).travelDay).toMatchObject({ nextCustomer: null, onlyVisit: false });
	await withoutModule("north", "schedule", async () => {
		expect((await read()).travelDay?.nextCustomer).toBe(next.name);
	});
	await rows(`update "order" set scheduled_until=? where id=?`, [noon + 86400, next.id]);
	await rows(
		"insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) values(?,?,?,1,1)",
		[org, next.id, engineer],
	);
	expect((await read()).travelDay).toMatchObject({ onlyVisit: true, nextCustomer: null });
	await rows("delete from order_worker_days where order_id=?", [next.id]);
	for (const at of [null, noon - 86400]) {
		await rows(`update "order" set scheduled_for=?,scheduled_until=null where id=?`, [at, next.id]);
		expect((await read()).travelDay).toMatchObject({ onlyVisit: false, nextCustomer: null });
	}
	await rows(`update "order" set status='cancelled' where id=?`, [next.id]);
	expect((await read()).travelDay?.onlyVisit).toBe(true);
	await rows(`update "order" set status='completed',completed_at=? where id=?`, [
		noon - 1000,
		next.id,
	]);
	expect((await read()).travelDay).toMatchObject({
		previousVisit: false,
		onlyVisit: false,
		nextCustomer: null,
	});
	await rows(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,travel_to_minutes) values(?,?,?,'Test',?,20)`,
		[org, next.id, engineer, day.toString()],
	);
	expect((await read()).travelDay?.previousVisit).toBe(true);
	await rows("delete from order_time where order_id=?", [next.id]);
	await rows(
		`update "order" set status='scheduled',completed_at=null,engineer_id=null where id=?`,
		[next.id],
	);
	expect((await read()).travelDay).toMatchObject({ onlyVisit: true, nextCustomer: null });
	await rows(`update "order" set scheduled_for=null where id=?`, [job.id]);
	expect((await read()).travelDay).toBeNull();
});

test("uses only the engineer's own consecutive effective events on one local day", async () => {
	const other = await value<string>("select id from user where id<>? limit 1", [user]);
	const event = (action: string, who: string, at: number, undone = false) =>
		rows(
			`insert into activity(organization_id,user_id,user_name,action,subject_type,subject_id,subject_label,created_at,undone_at)
		values(?,?,'Test',?,'order',?,?,?,?)`,
			[org, who, action, String(job.id), job.number, at, undone ? noon : null],
		);
	await event("departed", user, noon - 1200);
	await event("work_started", user, noon);
	await event("departed", other, noon - 600, true);
	await event("work_started", other, noon, true);
	const { visit } = await read();
	expect(visit.departedAt?.epochMilliseconds).toBe((noon - 1200) * 1000);
	expect(visit.startedAt?.epochMilliseconds).toBe(noon * 1000);
	await event("departed", user, noon - 1200);
	await event("work_started", other, noon);
	expect((await read()).visit).toMatchObject({ departedAt: null, startedAt: null });
	await event("departed", other, noon - 1200);
	await event("work_started", user, noon);
	expect((await read()).visit.departedAt).toBeNull();
	await event("departed", user, noon - 1200, true);
	await event("work_started", user, noon);
	expect((await read()).visit.departedAt).toBeNull();
	await event("departed", user, noon - 86400);
	await event("work_started", user, noon);
	expect((await read()).visit.departedAt).toBeNull();
	await event("work_started", user, noon);
	expect((await read()).visit.departedAt).toBeNull();
});
