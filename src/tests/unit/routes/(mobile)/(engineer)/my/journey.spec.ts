import { expect, test } from "vite-plus/test";

import { currentDay, startOfDay } from "#lib/dates.ts";
import { getMyJourney } from "#routes/(mobile)/(engineer)/my/journey.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	south,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const org = organizationId("north");
const actor = north.engineer;

test("the time sheet offers only authorized business locations and the engineer’s own previous work", async () => {
	const user = await value<string>("select id from user where email=?", [actor.email]);
	const worker = await value<number>(
		"select id from engineer where user_id=? and organization_id=?",
		[user, org],
	);
	const job = await value<number>(
		`select id from "order" where engineer_id=? and status='in_progress' limit 1`,
		[worker],
	);
	const prior = await value<number>(
		`select o.id from "order" o join customer_site s on s.customer_id=o.customer_id where o.engineer_id=? and o.status='scheduled' limit 1`,
		[worker],
	);
	const day = await as(actor, async () => currentDay());
	const noon = await as(
		actor,
		async () => startOfDay(day).add({ hours: 12 }).epochMilliseconds / 1000,
	);
	const read = () => as(actor, () => data(getMyJourney, String(job)));
	for (const tenant of [org, organizationId("south")]) {
		await rows(
			"insert into depot(organization_id,name,address,latitude,longitude) values(?,?,?,52,5)",
			[tenant, tenant, "Example"],
		);
	}
	expect((await as(south.engineer, () => call(getMyJourney, String(job)))).status).toBe(404);
	await rows(`update "order" set status='completed',completed_at=? where id=?`, [
		noon - 900,
		prior,
	]);
	for (const id of [job, prior]) {
		await rows("delete from order_site where order_id=?", [id]);
		await rows(
			`insert into order_site(organization_id,order_id,customer_id,site_id) select o.organization_id,o.id,o.customer_id,s.id from "order" o join customer_site s on s.customer_id=o.customer_id where o.id=? limit 1`,
			[id],
		);
	}
	await rows(
		"update customer_site set latitude=null,longitude=null where id=(select site_id from order_site where order_id=?)",
		[job],
	);
	const route = await read();
	expect(route.depots.map((d) => d.name)).toEqual([org]);
	expect(route.depots[0]).not.toHaveProperty("latitude");
	expect(route.sites.find((s) => s.id === route.meetingId)?.pinned).toBe(false);
	expect(route.previous).toBeNull();
	await rows(
		"update customer_site set latitude=52,longitude=5 where id=(select site_id from order_site where order_id=?)",
		[job],
	);
	await rows(
		"insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_start,work_end,work_minutes) values(?,?,?,'Test',?,'11:00','11:40',40)",
		[org, prior, worker, day.toString()],
	);
	expect((await read()).previous?.likely).toBe(false);
	for (const [action, at] of [
		["departed", noon],
		["work_started", noon + 1200],
	] as const) {
		await rows(
			`insert into activity(organization_id,user_id,user_name,action,subject_type,subject_id,subject_label,created_at) values(?,?,'Test',?,'order',?,'Test',?)`,
			[org, user, action, String(job), at],
		);
	}
	for (const mod of ["map", "schedule", "trips"] as const) {
		await withoutModule("north", mod, async () => {
			const updated = await read();
			expect(updated.sites.find((s) => s.id === updated.meetingId)?.pinned).toBe(true);
			expect(updated.previous?.likely).toBe(true);
			expect(updated.trip).toBeNull();
		});
	}
	await rows(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_start,work_end,work_minutes)
	select organization_id,id,engineer_id,'Test',?,'11:42','11:53',11 from "order" where engineer_id=? and status='scheduled' limit 1`,
		[day.toString(), worker],
	);
	expect((await read()).previous?.likely).toBe(false);
	await rows(
		"delete from order_time where worker_name='Test' and work_end='11:53' and engineer_id=?",
		[worker],
	);
	expect((await read()).previous?.likely).toBe(true);
	const [other] = await rows<{ id: number }>(
		`insert into activity(organization_id,user_id,user_name,action,subject_type,subject_id,subject_label,created_at)
	values(?,?,'Test','work_started','order','999999','Test',?) returning id`,
		[org, user, noon - 600],
	);
	expect((await read()).previous?.likely).toBe(false);
	await rows("update activity set undone_at=? where id=?", [noon, other.id]);
	expect((await read()).previous?.likely).toBe(true);
	await rows("update order_time set travel_back_minutes=10 where order_id=?", [prior]);
	expect((await read()).previous?.likely).toBe(false);
	await rows("update order_time set travel_back_minutes=0,work_end='11:10' where order_id=?", [
		prior,
	]);
	expect((await read()).previous?.likely).toBe(false);
	// Keeping a personal time entry after reassignment must not expose the old job's address.
	await rows(
		'update "order" set engineer_id=(select id from engineer where organization_id=? and id<>? limit 1) where id=?',
		[org, worker, prior],
	);
	expect((await read()).previous).toBeNull();
});
