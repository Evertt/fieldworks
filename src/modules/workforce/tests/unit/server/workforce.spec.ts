import { expect, test } from "vite-plus/test";

import { getSubjectActivity } from "#lib/components/activity/activity.remote.ts";
import { currentDay, mondayOf } from "#lib/dates.ts";
import { getAbsences } from "#lib/engineers/ui/availability.remote.ts";
import { getOrder, getTriage, saveOrderTime } from "#lib/orders/remotes.ts";
import { timeLines, timeTotals } from "#lib/orders/time/time.ts";
import { notificationTray } from "#lib/server/notifications/index.ts";
import { planning } from "#modules/workforce/server/read.ts";
import { hoursSheet } from "#modules/workforce/week.ts";
import {
	getWeek,
	getMonth,
	manageTime,
	manageAbsence,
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
import { versionOf } from "#unit/lib/server/activity/version.test-support.ts";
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
	const key = { id: String(own.id), version: String(own.version) };
	expect(await as(shltr.engineer, () => submit(deleteTime, key))).toMatchObject({ status: 404 });
	expect(
		await as(erik, () => submit(registerTime, { day: date, minutes: 60, ...key })),
	).toMatchObject({ status: 200 });
	expect(await as(erik, () => submit(deleteTime, key))).toHaveProperty("issues");
	const version = await versionOf(erik, "workforce_time", own.id);
	expect(await as(erik, () => submit(deleteTime, { ...key, version }))).toMatchObject({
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
	expect(await as(erik, () => submit(deleteTime, { id: String(id), version: "1" }))).toMatchObject({
		status: 404,
	});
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
				version: String(sheet.team[0].version),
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
	const rings = async (who: typeof north.owner) =>
		(await as(who, () => notificationTray("office"))).entries.some((e) => e.id === logged);
	expect(await rings(north.owner)).toBe(true);
	expect(await rings(north.member)).toBe(false);
	const accept = { id: key, action: "accepted", reason: "Fine" };
	expect(await as(north.member, () => submit(decideLeave, accept))).toMatchObject({ status: 403 });
	expect(await as(shltr.owner, () => submit(decideLeave, accept))).toMatchObject({ status: 404 });
	expect(await as(shltr.engineer, () => submit(withdrawLeave, { id: key }))).toMatchObject({
		status: 404,
	});
	expect(await as(north.owner, () => submit(decideLeave, accept))).toMatchObject({ status: 200 });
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
	const reasons = async (who: typeof north.owner) =>
		(await as(who, () => data(getAbsences, start.toString()))).filter((a) => a.engineerId === id);
	expect(await reasons(north.owner)).toEqual([
		expect.objectContaining({ label: expect.stringContaining("Leave") }),
	]);
	expect(await reasons(north.member)).toEqual([{ engineerId: id, start, end: start, label: null }]);
});

test("a planner learns that someone is away, never why, since when or until when", async () => {
	const [{ id }] = (await mine()).team;
	const monday = Temporal.PlainDate.from("2034-02-06");
	const day = monday.toString();
	const typeId = await value<number>(
		"select id from workforce_option where organization_id='org-north' and leave=1 limit 1",
	);
	// Leave, and an illness that goes on: a planner can't tell the two apart.
	const absent = (type: number | null, from: string, until: string | null) =>
		value<number>(
			`insert into workforce_absence(organization_id,engineer_id,type_id,start,"end",paid,state)
			 values('org-north',?,?,?,?,1,'approved') returning id`,
			[id, type, from, until],
		);
	const leave = await absent(typeId, "2034-01-30", "2034-02-07");
	const sick = await absent(null, "2034-02-07", null);
	try {
		const planned = await as(north.member, () =>
			planning({ start: monday, end: monday.add({ days: 2 }) }),
		);
		expect(planned.filter((a) => a.engineerId === id)).toEqual(
			[0, 1, 2].map((n) => {
				const date = monday.add({ days: n });
				return { engineerId: id, start: date, end: date, label: null };
			}),
		);

		const sheetOf = async (who: typeof north.owner) => {
			const sheet = await as(who, () => data(getWeek, day));
			return { sheet, worker: sheet.team.find((w) => w.id === id)! };
		};
		const planner = await sheetOf(north.member);
		expect(planner.sheet).toMatchObject({ details: false, absences: [] });
		expect(planner.worker).toMatchObject({ used: 0, total: 0 });
		expect(planner.worker.days.every((d) => d.away && d.absence === 0)).toBe(true);
		expect(hoursSheet(planner.sheet)[0]).not.toContain("Paid absence");
		const manager = await sheetOf(north.owner);
		expect(manager.sheet.details).toBe(true);
		expect(manager.sheet.absences.map((a) => a.row.id)).toEqual(
			expect.arrayContaining([leave, sick]),
		);
		expect(manager.worker.days[0]).toMatchObject({ away: false });
		expect(manager.worker.days[0].absence).toBeGreaterThan(0);
		expect(hoursSheet(manager.sheet)[0]).toContain("Paid absence");

		// Nor from the record's own history, though a manager reads it.
		const history = { type: "workforce_absence" as const, id: String(leave) };
		expect((await as(north.member, () => call(getSubjectActivity, history))).status).toBe(404);
		expect((await as(north.owner, () => call(getSubjectActivity, history))).status).toBe(200);
	} finally {
		await rows("delete from workforce_absence where id in (?,?)", [leave, sick]);
	}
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
	expect(await as(north.owner, () => submit(decideLeave, refusal))).toHaveProperty("issues");
	await as(north.owner, () => submit(decideLeave, { ...refusal, reason: "Cover needed" }));
	expect((await mine()).absences[0].row.reason).toBe("Cover needed");
	expect(
		await as(north.owner, () => submit(keepOption, { name: "Personal", kind: "leave" })),
	).toMatchObject({ status: 200 });
	const auto = (await mine()).options.find((o) => o.name === "Personal")!;
	await as(erik, () => submit(requestLeave, { start, typeId: String(auto.id) }));
	expect((await mine()).absences[0].row).toMatchObject({ paid: false, state: "approved" });
});
test("the reporting engineer closes an illness without erasing a same-day absence", async () => {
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
	).toHaveLength(1);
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
	expect(hoursSheet(report).map((row) => row[0])).toContain('=1+1,"after"');
});

test("managers register and correct team time without crossing tenants or losing a version", async () => {
	const engineerId = String((await mine()).team[0].id);
	const input = { engineerId, day: "2032-02-02", minutes: 60 };
	expect(await as(north.member, () => submit(manageTime, input))).toMatchObject({ status: 403 });
	expect(await as(shltr.owner, () => submit(manageTime, input))).toMatchObject({ status: 404 });
	expect(await as(north.owner, () => submit(manageTime, input))).toMatchObject({ status: 200 });
	const month = () => as(north.member, () => data(getMonth, "2032-02-18"));
	const team = async () => (await month()).team.find((w) => String(w.id) === engineerId)!;
	const worker = await team();
	expect(worker.days).toHaveLength(29);
	expect(worker.target).toBe(20 * 480);
	const saved = worker.days[1].entries[0];
	const change = { ...input, minutes: 120, id: String(saved.id), version: String(saved.version) };
	expect(await as(north.owner, () => submit(manageTime, change))).toMatchObject({ status: 200 });
	expect(await as(north.owner, () => submit(manageTime, change))).toHaveProperty("issues");
	expect((await team()).total).toBe(120);
	expect(hoursSheet(await month())[0]).toContain("2032-02-29");
	expect(hoursSheet(await month())[0]).not.toContain("2032-03-01");
	expect(
		await value(
			"select count(*) from activity where subject_type='workforce_time' and subject_id=?",
			[change.id],
		),
	).toBe(2);
});
test("manager corrections to leave and sickness reach the engineer and the planner", async () => {
	const sheet = await mine();
	const engineerId = String(sheet.team[0].id);
	const start = "2020-06-08";
	const sick = { engineerId, start, end: start };
	expect(await as(shltr.owner, () => submit(manageAbsence, sick))).toMatchObject({ status: 404 });
	expect(await as(north.member, () => submit(manageAbsence, sick))).toMatchObject({ status: 403 });
	const save = (input: Record<string, string>) =>
		as(north.owner, () => submit(manageAbsence, input));
	const personal = () => as(erik, () => data(myWeek, start));
	expect(await save(sick)).toMatchObject({ status: 200 });
	expect((await personal()).team[0].days[0].absence).toBe(480);
	const correction = async () => {
		const { row } = (await personal()).absences[0];
		return { id: String(row.id), version: String(row.version) };
	};
	const extend = { ...sick, ...(await correction()), end: "2020-06-10" };
	expect(await save(extend)).toMatchObject({ status: 200 });
	expect(await save(extend)).toHaveProperty("issues");
	expect((await personal()).team[0].days.map((d) => d.absence)).toEqual([480, 480, 0, 0, 0, 0, 0]);
	const leave = {
		engineerId,
		typeId: String(sheet.options.find((o) => o.leave && o.paid && o.approval)!.id),
		start: "2020-06-11",
	};
	expect(await save(leave)).toMatchObject({ status: 200 });
	expect(await save({ ...leave, ...(await correction()), start: "2020-06-12" })).toMatchObject({
		status: 200,
	});
	expect((await personal()).team[0].days.map((d) => d.absence)).toEqual([
		480, 480, 0, 0, 480, 0, 0,
	]);
});
test("the assistant proposes nobody who's away", async () => {
	const org = "org-north";
	const number = "AWAY-1";
	const order = await value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description)
		 select organization_id, ?, min(id), 'malfunction', 'requested', 'high', 'Door stuck' from customer
		 where organization_id = ? returning id`,
		[number, org],
	);
	await rows("insert into order_request(organization_id,order_id,reporter_name) values(?,?,'A')", [
		org,
		order,
	]);
	const proposal = async () => (await as(north.member, () => data(getTriage, number)))!.slot;
	const first = (await proposal())!;
	const away = (engineer: number) =>
		value<number>(
			`insert into workforce_absence(organization_id,engineer_id,start,"end",paid,state)
			 values(?,?,?,?,1,'approved') returning id`,
			[org, engineer, now.toString(), now.add({ days: 30 }).toString()],
		);
	await away(first.engineerId);
	const next = await proposal();
	expect(next?.engineerId).not.toBe(first.engineerId);
	for (const { id } of await rows<{ id: number }>(
		"select id from engineer where organization_id=?",
		[org],
	)) {
		await away(id);
	}
	expect(await proposal()).toBeNull();
});

test("editing a timed entry keeps the signed correction until replaced by explicit minutes", async () => {
	const engineer = (await mine()).team[0].id;
	const id = String(
		await value<number>(
			`insert into workforce_time
	(organization_id,engineer_id,day,start,"end",minutes,correction_minutes,travel,distance)
	values('org-north',?,'2031-02-03','08:00','16:00',450,-30,0,0) returning id`,
			[engineer],
		),
	);
	const save = async (fields: Record<string, string | number>) => {
		const version = await versionOf(erik, "workforce_time", Number(id));
		return as(erik, () =>
			submit(registerTime, { id, version, day: "2031-02-03", description: "Bench", ...fields }),
		);
	};
	const minutes = () => value("select minutes from workforce_time where id=?", [id]);
	expect(await save({ start: "08:00", end: "16:00" })).toMatchObject({ status: 200 });
	expect(await minutes()).toBe(450);
	expect(await save({ start: "08:00", end: "08:25" })).toHaveProperty("issues");
	expect(await save({ start: "08:00", end: "17:00" })).toMatchObject({ status: 200 });
	expect(await minutes()).toBe(510);
	expect(await save({ minutes: 300 })).toMatchObject({ status: 200 });
	expect(await minutes()).toBe(300);
	expect(await value("select correction_minutes from workforce_time where id=?", [id])).toBe(0);
});

test("one stored total spans a weekend and New Year once on sheets and allowances", async () => {
	const { team, options } = await mine();
	const id = team[0].id;
	const type = options.find((o) => o.leave && o.paid)!.id;
	await rows(
		`insert into workforce_absence(organization_id,engineer_id,type_id,start,"end",minutes,paid,state)
	values('org-north',?,?,'2032-12-31','2033-01-03',600,1,'approved')`,
		[id, type],
	);
	const personal = async (day: string) => (await as(erik, () => data(myWeek, day))).team[0];
	const dec = await personal("2032-12-31"),
		jan = await personal("2033-01-03");
	expect(dec.days.map((d) => d.absence)).toEqual([0, 0, 0, 0, 480, 0, 0]);
	expect(dec.used).toBe(480);
	expect(jan.days[0].absence).toBe(120);
	expect(jan.used).toBe(120);
});

test("pending imported sickness cannot be decided or withdrawn as leave", async () => {
	const [{ id }] = (await mine()).team;
	const key = String(
		await value<number>(
			`insert into workforce_absence(organization_id,engineer_id,start,paid,state)
	values('org-north',?,'2020-03-02',1,'pending') returning id`,
			[id],
		),
	);
	expect(await as(erik, () => submit(withdrawLeave, { id: key }))).toHaveProperty("issues");
	expect(
		await as(north.owner, () => submit(decideLeave, { id: key, action: "accepted" })),
	).toHaveProperty("issues");
	await rows("delete from workforce_absence where id=?", [key]);
});

test("the gate selects the audience for a manager who is also an engineer", async () => {
	const membership =
		"where organization_id='org-north' and user_id=(select id from user where email=?)";
	await rows("update member set role='admin,engineer' " + membership, [erik.email]);
	try {
		const personal = await mine();
		const [worker] = personal.team;
		expect(personal.team).toHaveLength(1);
		expect(personal.absences.every(({ row }) => row.engineerId === worker.id)).toBe(true);
		expect((await as(erik, () => data(getWeek, date))).team.length).toBeGreaterThan(1);
	} finally {
		await rows("update member set role='engineer' " + membership, [erik.email]);
	}
});

test("the log names what changed: hours as a duration, a project by its name", async () => {
	const engineerId = String((await mine()).team[0].id);
	await as(north.owner, () => submit(keepOption, { name: "Stocktaking", kind: "project" }));
	const project = await value("select id from workforce_option where name='Stocktaking'");
	const input = { engineerId, day: "2033-02-02", minutes: 60 };
	const saved = (more: object = {}) =>
		as(north.owner, () => submit(manageTime, { ...input, ...more }));
	expect(await saved()).toMatchObject({ status: 200 });
	const id = String(await value("select max(id) from workforce_time"));
	const change = {
		id,
		version: await versionOf(north.owner, "workforce_time", Number(id)),
		minutes: 90,
		projectId: String(project),
	};
	expect(await saved(change)).toMatchObject({ status: 200 });
	const [entry] = await as(north.member, () =>
		data(getSubjectActivity, { type: "workforce_time", id }),
	);
	expect(entry.changes).toHaveLength(2);
	expect(entry.changes).toEqual(
		expect.arrayContaining([
			{ field: "Project", before: "—", after: "Stocktaking" },
			expect.objectContaining({ field: "Work", after: expect.stringContaining("30") }),
		]),
	);
	expect(entry.subject.target).not.toBeNull();
});

test("a stale workforce setting cannot replace a newer leave type or annual contract", async () => {
	await as(north.owner, async () => {
		const { options, workers } = await data(getSettings, week.year);
		const option = options.find((o) => o.leave && o.active)!;
		const input = {
			id: String(option.id),
			version: String(option.version),
			kind: "leave",
			name: option.name,
			paid: !option.paid,
			approval: option.approval,
		};
		expect(await submit(keepOption, input)).toMatchObject({ status: 200 });
		expect(await submit(keepOption, { ...input, paid: option.paid })).toMatchObject({
			status: 400,
			issues: [{ path: ["version"] }],
		});
		const worker = workers[0];
		const contract = {
			engineerId: String(worker.id),
			year: String(week.year),
			weekly: worker.weekly === 32 * 60 ? 36 : 32,
			allowance: 100,
			version: String(worker.version),
		};
		expect(await submit(keepContract, contract)).toMatchObject({ status: 200 });
		expect(await submit(keepContract, { ...contract, weekly: 40 })).toMatchObject({
			status: 400,
			issues: [{ path: ["version"] }],
		});
	});
});

test.each([
	{ day: "2026-12-21", split: false },
	{ day: "2026-12-22", split: true },
])(
	"Atlas and Bosch count the middle drive once in Hours (split shift: $split)",
	async ({ day, split }) => {
		const [{ id }] = (await mine()).team;
		const visit = async (site: string, entries: Record<string, unknown>[]) => {
			const number = `${site}-${day}`;
			const orderId = await value<number>(
				`insert into "order"(organization_id,number,customer_id,engineer_id,type,status,priority,description)
			select organization_id,?,id,?,'repair','in_progress','normal',? from customer where organization_id='org-north' limit 1 returning id`,
				[number, id, site],
			);
			return as(north.member, async () => {
				for (const entry of entries) {
					expect(
						await submit(saveOrderTime, { orderId: String(orderId), day, ...entry }),
					).toMatchObject({ status: 200 });
				}
				return (await data(getOrder, number)).time;
			});
		};
		const atlas = await visit("Atlas", [
			{ workStart: "08:20", workEnd: "09:50", travelToMinutes: 20, distanceTo: 14 },
		]);
		const outward = { workStart: "10:15", travelToMinutes: 25, distanceTo: 18 };
		const home = { workEnd: "14:15", travelBackMinutes: 15, distanceBack: 9 };
		const bosch = await visit(
			"Bosch",
			split
				? [
						{ ...outward, workEnd: "12:00" },
						{ workStart: "12:30", ...home },
					]
				: [{ ...outward, ...home, breakMinutes: 30 }],
		);
		expect(timeTotals(atlas)).toEqual({ payable: 90, travel: 20, distance: 14 });
		expect(timeTotals(bosch)).toEqual({ payable: 210, travel: 40, distance: 27 });
		// The sheet and the work-order PDF use the same lines per entry.
		expect(atlas.flatMap(timeLines)).toContain("Travel: 20 mins · 14 km");
		expect(bosch.flatMap(timeLines)).toEqual(
			expect.arrayContaining(
				split ? ["Travel: 25 mins · 18 km", "Travel: 15 mins · 9 km"] : ["Travel: 40 mins · 27 km"],
			),
		);
		const [worker] = (await as(erik, () => data(myWeek, day))).team;
		expect(worker.days.find((d) => d.date.toString() === day)).toMatchObject({
			work: 300,
			travel: 60,
			distance: 41,
			total: 360,
		});
	},
);
