import { expect, test } from "vite-plus/test";

import { currentDay, mondayOf } from "#lib/dates.ts";
import { getAbsences } from "#lib/engineers/ui/availability.remote.ts";
import { notificationTray } from "#lib/server/notifications/index.ts";
import { planning } from "#modules/workforce/server/read.ts";
import { csv } from "#modules/workforce/week.ts";
import {
	getWeek,
	myWeek,
	getSettings,
	keepContract,
	keepOption,
	registerTime,
	deleteTime,
	requestLeave,
	decideLeave,
	withdrawLeave,
	reportSick,
	recover,
} from "#modules/workforce/workforce.remote.ts";
import { getMyNotifications } from "#routes/(field)/notifications.remote.ts";
import {
	as,
	call,
	data,
	north,
	shltr,
	south,
	rows,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
const erik = north.engineer;
const now = currentDay();
const week = mondayOf(now).add({ weeks: 3 });
const date = week.toString();
const mine = () => as(erik, () => data(myWeek, date));
const office = () => as(north.member, () => data(getWeek, date));
const entry = { day: date, start: "23:00", end: "01:00", travel: 30, distance: 10 };
test("office, settings and field have separate gates", async () => {
	expect((await as(erik, () => call(getWeek, date))).status).toBe(403);
	expect((await as(north.member, () => call(getSettings, week.year))).status).toBe(403);
	expect((await as(north.customer, () => call(myWeek, date))).status).toBe(403);
	expect((await as(south.owner, () => call(getWeek, date))).status).toBe(404);
	await withoutModule("north", "workforce", async () =>
		expect((await as(erik, () => call(myWeek, date))).status).toBe(404),
	);
	expect((await mine()).team).toHaveLength(1);
	expect((await office()).team.length).toBeGreaterThan(1);
});
test("weekly totals use live order time after reassignment without revealing the order", async () => {
	const [{ id }] = (await mine()).team;
	const order = await value<number>(
		'select id from "order" where organization_id=? and engineer_id<>? limit 1',
		["org-north", id],
	);
	const visit = await value<number>(
		"insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_minutes,extra_minutes,correction_minutes,travel_to_minutes) values(?,?,?,?,?,90,15,-5,20) returning id",
		["org-north", order, id, "Erik", date],
	);
	expect(await as(erik, () => submit(registerTime, entry))).toMatchObject({ status: 200 });
	let [worker] = (await mine()).team;
	expect(worker.days[0]).toMatchObject({
		work: 220,
		travel: 50,
		total: 270,
		distance: 10,
		orders: [{ number: null }],
	});
	expect(worker.total).toBe(270);
	await rows("update order_time set work_minutes=60 where id=?", [visit]);
	[worker] = (await mine()).team;
	expect(worker.total).toBe(240);
	expect((await office()).team.find((w) => w.id === id)?.total).toBe(240);
	const own = worker.days[0].entries[0];
	const key = { id: String(own.id), revision: String(own.revision) };
	expect(await as(shltr.engineer, () => submit(deleteTime, key))).toMatchObject({ status: 404 });
	expect(
		await as(erik, () => submit(registerTime, { day: date, minutes: 60, ...key })),
	).toMatchObject({ status: 200 });
	expect(await as(erik, () => submit(deleteTime, key))).toHaveProperty("issues");
	expect(await as(erik, () => submit(deleteTime, { ...key, revision: "2" }))).toMatchObject({
		status: 200,
	});
	expect((await mine()).team[0].total).toBe(90);
});
test("a forged project, another engineer's entry and ambiguous durations are refused", async () => {
	const foreign = await value<number>(
		"select id from workforce_option where organization_id='org-shltr' limit 1",
	);
	const own = (await mine()).team[0].id;
	const id = await value<number>(
		"select id from workforce_time where organization_id='org-north' and engineer_id<>? limit 1",
		[own],
	);
	expect(await as(erik, () => submit(deleteTime, { id: String(id), revision: "1" }))).toMatchObject(
		{ status: 404 },
	);
	expect(
		await as(erik, () => submit(registerTime, { ...entry, projectId: String(foreign) })),
	).toMatchObject({ status: 404 });
	for (const input of [
		{ ...entry, minutes: 10 },
		{ ...entry, end: "" },
		{ day: date, minutes: -5 },
	])
		expect(await as(erik, () => submit(registerTime, input))).toHaveProperty("issues");
});
test("the office decides once, both bells ring, approved leave changes balance and planning", async () => {
	const sheet = await mine();
	const [{ id }] = sheet.team;
	const typeId = String(sheet.options.find((o) => o.leave && o.approval && o.paid)!.id);
	expect(
		await as(north.owner, () =>
			submit(keepContract, {
				engineerId: String(id),
				year: String(week.year),
				weekly: 32,
				allowance: 100,
			}),
		),
	).toMatchObject({ status: 200 });
	const start = week.add({ days: 1 });
	const request = { typeId, start: start.toString(), minutes: 90 };
	const before = (await mine()).team[0].used;
	expect(await as(erik, () => submit(requestLeave, request))).toMatchObject({ status: 200 });
	expect(await as(erik, () => submit(requestLeave, request))).toHaveProperty("issues");
	const key = String((await mine()).absences[0].row.id);
	const logged = await value<number>(
		"select max(id) from activity where subject_type='workforce_absence' and subject_id=?",
		[key],
	);
	const tray = await as(north.member, () => notificationTray("office"));
	expect(tray.entries.some((e) => e.subject.type === "workforce_absence" && e.id === logged)).toBe(
		true,
	);
	const accept = { id: key, action: "accepted", reason: "Fine" };
	expect(await as(shltr.owner, () => submit(decideLeave, accept))).toMatchObject({ status: 404 });
	expect(await as(shltr.engineer, () => submit(withdrawLeave, { id: key }))).toMatchObject({
		status: 404,
	});
	expect(await as(north.member, () => submit(decideLeave, accept))).toMatchObject({ status: 200 });
	expect(await as(erik, () => submit(withdrawLeave, { id: key }))).toHaveProperty("issues");
	expect(
		(await as(erik, () => data(getMyNotifications))).entries.some(
			(e) => e.subject.type === "workforce_absence",
		),
	).toBe(true);
	const [worker] = (await mine()).team;
	expect(worker).toMatchObject({
		used: before + 90,
		weekly: 1920,
		allowance: 6000,
		total: 180,
		difference: -1740,
	});
	expect(await as(south.owner, () => data(getAbsences, start.toString()))).toEqual([]);
	expect(await as(north.member, () => data(getAbsences, start.toString()))).toContainEqual(
		expect.objectContaining({ engineerId: id }),
	);
});
test("withdrawal, rejection reason and automatic approval", async () => {
	const { options } = await mine();
	const start = week.add({ days: 2 }).toString();
	const request = { start, typeId: String(options.find((o) => o.leave && o.approval)!.id) };
	await as(erik, () => submit(requestLeave, request));
	const first = String((await mine()).absences[0].row.id);
	expect(await as(erik, () => submit(withdrawLeave, { id: first }))).toMatchObject({ status: 200 });
	await as(erik, () => submit(requestLeave, request));
	const refusal = { id: String((await mine()).absences[0].row.id), action: "rejected" };
	expect(await as(north.member, () => submit(decideLeave, refusal))).toHaveProperty("issues");
	await as(north.member, () => submit(decideLeave, { ...refusal, reason: "Cover needed" }));
	expect((await mine()).absences[0].row.reason).toBe("Cover needed");
	expect(
		await as(north.owner, () => submit(keepOption, { name: "Personal", kind: "leave" })),
	).toMatchObject({ status: 200 });
	const auto = (await mine()).options.find((o) => o.name === "Personal")!;
	await as(erik, () => submit(requestLeave, { start, typeId: String(auto.id) }));
	expect((await mine()).absences[0].row).toMatchObject({ paid: false, state: "approved" });
});
test("only the reporting engineer can close an illness, return day is available", async () => {
	expect(await as(erik, () => submit(reportSick, {}))).toMatchObject({ status: 200 });
	expect(await as(erik, () => submit(reportSick, {}))).toHaveProperty("issues");
	const sheet = await mine();
	const target = { id: String(sheet.absences[0].row.id) };
	expect(await as(shltr.engineer, () => submit(recover, target))).toMatchObject({ status: 404 });
	expect(await as(erik, () => submit(recover, target))).toMatchObject({ status: 200 });
	expect(await as(erik, () => submit(recover, target))).toHaveProperty("issues");
	expect(
		(await as(north.member, () => planning({ start: now, end: now }))).filter(
			(a) => a.engineerId === sheet.team[0].id,
		),
	).toHaveLength(0);
});

test("a New Year week uses the contract in force on each weekday, CSV escapes formula-like names", async () => {
	const [{ id }] = (await mine()).team;
	for (const year of [2030, 2031]) {
		await as(north.owner, () =>
			submit(keepContract, {
				engineerId: String(id),
				year: String(year),
				weekly: year === 2030 ? 40 : 30,
				allowance: 100,
			}),
		);
	}
	const report = await as(erik, () => data(myWeek, "2030-12-30"));
	const [worker] = report.team;
	expect(worker.weekly).toBe(2040);
	worker.name = '=1+1,"after"';
	expect(csv(report)).toContain(`"'=1+1,""after"""`);
});
