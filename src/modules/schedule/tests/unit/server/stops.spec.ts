import { expect, test } from "vite-plus/test";

import { currentDay, startOfDay } from "#lib/dates.ts";
import { arrangeVisits, getSchedule } from "#modules/schedule/schedule.remote.ts";
import { getMyWork } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { groupByDay } from "#routes/(mobile)/(engineer)/my/work.ts";
import {
	as,
	data,
	north,
	south,
	rows,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

test("a day's sequence belongs to the assigned engineer, keeps appointments, and rejects stale or foreign stops", async () => {
	const today = currentDay();
	const day = today.toString();
	const worker = await value<number>(
		"select e.id from engineer e join user u on e.user_id=u.id where e.organization_id='org-north' and u.email=?",
		[north.engineer.email],
	);
	const jobs = await rows<{ id: number }>(
		'select id from "order" where organization_id=? and engineer_id=? and status=? order by id limit 2',
		["org-north", worker, "scheduled"],
	);
	expect(jobs).toHaveLength(2);
	const start = startOfDay(today).epochMilliseconds / 1000;
	for (const [i, job] of jobs.entries())
		await rows('update "order" set scheduled_for=? where id=?', [start + (8 + i) * 3600, job.id]);
	const work = async () => await as(north.engineer, () => data(getMyWork));
	const visits = async () =>
		groupByDay((await work()).open, today).find((group) => group.day?.equals(today))!.orders;
	const before = await visits();
	const ids = before.map((job) => job.id);
	const stops = ids.map((id, i) => ({
		before: String(id),
		after: String(ids[ids.length - i - 1]),
	}));
	const input = { day, engineerId: String(worker), stops };
	const save = () => as(north.member, () => submit(arrangeVisits, input));
	expect((await as(south.owner, () => submit(arrangeVisits, input))).status).toBe(404);
	expect((await as(north.engineer, () => submit(arrangeVisits, input))).status).toBe(403);
	const foreign = await value<number>('select id from "order" where organization_id=? limit 1', [
		"org-south",
	]);
	expect(
		await as(north.member, () =>
			submit(arrangeVisits, {
				...input,
				stops: [{ ...stops[0], after: String(foreign) }, ...stops.slice(1)],
			}),
		),
	).toHaveProperty("issues");
	expect(await save()).toMatchObject({ status: 200 });
	expect(await save()).toHaveProperty("issues");
	const board = await as(north.owner, () => data(getSchedule, day));
	expect(board.stops.filter((s) => s.engineerId === worker)).toHaveLength(ids.length);
	const after = await visits();
	expect(after.map((job) => job.id)).toEqual(ids.toReversed());
	expect(after.map((job) => job.scheduledFor?.toString())).toEqual(
		before.map((job) => job.scheduledFor?.toString()).reverse(),
	);
	const next = (await work()).next;
	if (next) expect(next.id).toBe(after[0].id);
	await withoutModule("north", "schedule", async () =>
		expect((await visits()).map((job) => job.id)).toEqual(ids),
	);
	await rows('update "order" set engineer_id=null where id=?', [after[0].id]);
	expect((await visits()).map((job) => job.id)).not.toContain(after[0].id);
});
