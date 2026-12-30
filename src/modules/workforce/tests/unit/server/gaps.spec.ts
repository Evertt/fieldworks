import { expect, test } from "vite-plus/test";

import { saveOrderTime } from "#lib/orders/remotes.ts";
import { timeline } from "#modules/workforce/timeline.ts";
import { hoursSheet } from "#modules/workforce/week.ts";
import {
	confirmJourney,
	deleteTime,
	getWeek,
	myWeek,
	registerTime,
	manageTime,
} from "#modules/workforce/workforce.remote.ts";
import { saveTravelDay } from "#unit/lib/orders/server/travel.test-support.ts";
import { as, data, north, shltr, submit, rows, value } from "#unit/lib/server/harness/index.ts";

const mine = async (day: string) =>
	(await as(north.engineer, () => data(myWeek, day))).team[0].days.find(
		(d) => d.date.toString() === day,
	)!;
const add = async (day: string, start: string, end: string, extra: Record<string, unknown> = {}) =>
	as(north.engineer, () => submit(registerTime, { day, start, end, ...extra }));
const record = async (
	day: string,
	start: string,
	end: string,
	extra: Record<string, unknown> = {},
) => expect((await add(day, start, end, extra)).status).toBe(200);
const gaps = async (day: string) => [...timeline(await mine(day)).gaps.values()];
const lunch = { start: "12:00", end: "12:30" };
const task = { start: "13:00", end: "13:20" };

test("a break labels unpaid time, a workshop task counts once, and Undo removes only the chosen task", async () => {
	const day = "2034-05-01";
	await record(day, "11:00", "12:00");
	await record(day, "12:30", "13:00");
	await record(day, "13:20", "14:20");
	expect(await gaps(day)).toEqual([lunch, task]);
	expect((await mine(day)).total).toBe(150);
	await record(day, lunch.start, lunch.end, { gap: "break" });
	expect((await mine(day)).total).toBe(150);
	expect(await gaps(day)).toEqual([task]);
	await record(day, task.start, task.end, { gap: "workshop" });
	expect((await add(day, task.start, task.end, { gap: "workshop" })).status).toBe(400);
	const saved = await mine(day);
	expect(saved.total).toBe(170);
	expect(timeline(saved).timed).toHaveLength(5);
	expect(saved.entries.find((r) => r.gap === "break")).toMatchObject({ minutes: 0 });
	expect(await gaps(day)).toEqual([]);
	const job = saved.entries.find((r) => r.gap === "workshop")!;
	const key = { id: String(job.id), version: String(job.version) };
	expect((await as(shltr.engineer, () => submit(deleteTime, key))).status).toBe(404);
	expect((await as(north.engineer, () => submit(deleteTime, key))).status).toBe(200);
	expect((await mine(day)).total).toBe(150);
	expect(await gaps(day)).toEqual([task]);
});

test("incomplete or overlapping evidence suppresses gaps, including the previous week's overnight shift", async () => {
	const day = "2034-06-05";
	await record(day, "08:00", "09:00");
	expect(await gaps(day)).toEqual([]);
	await record(day, "09:14", "10:00");
	expect(await gaps(day)).toEqual([]);
	await record(day, "10:15", "11:00");
	expect(await gaps(day)).toEqual([{ start: "10:00", end: "10:15" }]);
	await record("2034-06-04", "23:00", "08:30");
	expect(await gaps(day)).toEqual([]);
	expect(timeline(await mine(day)).overlaps.size).toBe(1);
	expect(timeline(await mine(day)).overnight.size).toBe(1);
	expect((await as(north.engineer, () => data(myWeek, day))).team[0].total).toBe(151);
	await record(day, "10:30", "11:30");
	expect(timeline(await mine(day)).overlaps.size).toBe(3);
	const tomorrow = "2034-06-06";
	await record(tomorrow, "11:00", "12:00");
	await record(tomorrow, "12:30", "13:00");
	expect(await gaps(tomorrow)).toEqual([lunch]);
	for (const extra of [
		{ gap: "break", minutes: 30 },
		{ gap: "parts", travel: 15 },
		{ gap: "other", distance: 8 },
	])
		expect((await add(tomorrow, lunch.start, lunch.end, extra)).status).toBe(400);
	await record(tomorrow, "", "", { travel: 15 });
	expect(await gaps(tomorrow)).toEqual([]);
	expect((await add(tomorrow, lunch.start, lunch.end, { gap: "break" })).status).toBe(400);
});

test("a reopened five-day week agrees with the office and its spreadsheet", async () => {
	const monday = "2034-07-03";
	for (let d = 0; d < 5; d++) {
		const day = Temporal.PlainDate.from(monday).add({ days: d }).toString();
		await record(day, "11:00", "12:00");
		await record(day, "12:30", "13:00");
		await record(day, lunch.start, lunch.end, {
			gap: d === 0 ? "break" : d % 2 ? "other" : "parts",
		});
	}
	const worker = (await as(north.engineer, () => data(myWeek, monday))).team[0];
	expect(worker.total).toBe(570);
	expect(worker.days.slice(0, 5).map((d) => timeline(d).gaps.size)).toEqual([0, 0, 0, 0, 0]);
	const office = await as(north.member, () => data(getWeek, monday));
	const index = office.team.findIndex((w) => w.id === worker.id);
	expect(office.team[index].total).toBe(570);
	expect(hoursSheet(office)[index + 1].slice(1, 6)).toEqual([90, 120, 120, 120, 120]);
});

test("a gap can be shortened or relabelled without losing version and ownership checks", async () => {
	const day = "2034-08-07";
	await record(day, "11:00", "12:00");
	await record(day, "12:30", "13:00");
	await record(day, lunch.start, lunch.end, { gap: "break" });
	const saved = (await mine(day)).entries.find((row) => row.gap === "break")!;
	const key = { id: String(saved.id), version: String(saved.version) };
	expect(
		(await as(shltr.engineer, () => submit(registerTime, { day, ...lunch, ...key, gap: "other" })))
			.status,
	).toBe(404);
	expect((await add(day, "11:50", "12:20", { ...key, gap: "other" })).status).toBe(400);
	await record(day, "12:10", "12:30", { ...key, gap: "parts" });
	expect((await mine(day)).total).toBe(110);
	expect((await as(north.engineer, () => submit(deleteTime, key))).status).toBe(400);
	const savedParts = (await mine(day)).entries.find((row) => row.gap === "parts")!;
	await record(day, "12:10", "12:30", {
		...key,
		version: String(savedParts.version),
		gap: "break",
	});
	expect((await mine(day)).total).toBe(90);
});

test("a deducted visit break leaves other gaps open, but newly overlapping visits block paying a previous break", async () => {
	const day = "2034-09-04";
	const { id: worker } = (await as(north.engineer, () => data(myWeek, day))).team[0];
	const id = await value<number>(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_start,work_end,work_minutes,break_minutes)
 select organization_id,id,?,'Erik',?,'10:00','12:00',90,30 from "order" where organization_id='org-north' limit 1 returning id`,
		[worker, day],
	);
	await record(day, "12:30", "13:00");
	expect(await gaps(day)).toEqual([lunch]);
	await record(day, lunch.start, lunch.end, { gap: "break" });
	const entry = (await mine(day)).entries.find((r) => r.gap === "break")!;
	const key = { id: String(entry.id), version: String(entry.version) };
	const pay = { ...key, gap: "workshop" };
	const office = (start: string) =>
		as(north.owner, () =>
			submit(manageTime, { ...pay, day, start, end: lunch.end, engineerId: String(worker) }),
		);
	await rows("update order_time set work_end='12:10',work_minutes=100 where id=?", [id]);
	expect((await add(day, lunch.start, lunch.end, pay)).status).toBe(400);
	expect((await office(lunch.start)).status).toBe(400);
	expect((await mine(day)).total).toBe(130);
	expect((await office("12:10")).status).toBe(200);
	expect((await mine(day)).total).toBe(150);
	await rows("update order_time set work_end='12:20',work_minutes=110 where id=?", [id]);
	await record(day, "", "", { travel: 15 });
	const paid = (await mine(day)).entries.find((r) => r.gap === "workshop")!;
	await record(day, "12:20", "12:30", { ...pay, version: String(paid.version) });
	const trimmed = await mine(day);
	expect(timeline(trimmed).overlaps.size).toBe(0);
	expect(trimmed.total).toBe(165);
});

test.each(["visit", "return"])(
	"a Sunday-night %s blocks Monday overlap without moving its minutes into the new week",
	async (kind) => {
		const sunday = kind === "visit" ? "2034-10-01" : "2034-10-08";
		const monday = Temporal.PlainDate.from(sunday).add({ days: 1 }).toString();
		const { bosch } = await saveTravelDay(sunday);
		const clocks = { start: "23:50", end: "00:20" };
		if (kind === "visit") {
			expect(
				(
					await as(north.engineer, () =>
						submit(saveOrderTime, {
							orderId: String(bosch.order.id),
							day: sunday,
							workStart: clocks.start,
							workEnd: clocks.end,
						}),
					)
				).status,
			).toBe(200);
		} else {
			const back = (await mine(sunday)).orders.find((o) => o.id === bosch.time[0].id)!.legs[1];
			const input = {
				entryId: String(back.entryId),
				entryVersion: String(back.entryVersion),
				leg: "back",
				version: "0",
				...clocks,
			};
			expect(
				(await as(north.engineer, () => submit(confirmJourney, { ...input, day: monday }))).status,
			).toBe(400);
			expect(
				(await as(north.engineer, () => submit(confirmJourney, { ...input, day: sunday }))).status,
			).toBe(200);
		}
		await record(monday, "00:05", "00:10");
		await record(monday, "00:30", "01:00");
		const worker = (await as(north.engineer, () => data(myWeek, monday))).team[0];
		expect(worker.total).toBe(35);
		const events = timeline(worker.days[0]);
		expect(events.overnight.has(events.timed[0].key)).toBe(true);
		expect(events.gaps.size).toBe(0);
		expect((await mine(sunday)).total).toBe(kind === "visit" ? 390 : 375);
	},
);

test("moving a visit moves the total, while the original timed journey still blocks its interval", async () => {
	const day = "2034-11-06";
	const { bosch } = await saveTravelDay(day);
	const back = (await mine(day)).orders.find((o) => o.id === bosch.time[0].id)!.legs[1];
	const entryId = String(back.entryId);
	const version = String(back.entryVersion);
	expect(
		(
			await as(north.engineer, () =>
				submit(confirmJourney, {
					entryId,
					entryVersion: version,
					day,
					leg: "back",
					version: "0",
					start: "15:00",
					end: "16:00",
				}),
			)
		).status,
	).toBe(200);
	expect(
		(
			await as(north.engineer, () =>
				submit(saveOrderTime, {
					entryId,
					version,
					orderId: String(bosch.order.id),
					day: "2034-11-01",
					workStart: "10:15",
					workEnd: "14:15",
					breakMinutes: 30,
					travelToMinutes: 25,
					distanceTo: 18,
					travelBackMinutes: 15,
					distanceBack: 9,
				}),
			)
		).status,
	).toBe(200);
	// The morning visit has no timed departure. Confirm it so only the displaced return limits suggestions.
	const outward = (await mine(day)).orders[0].legs[0];
	expect(
		(
			await as(north.engineer, () =>
				submit(confirmJourney, {
					entryId: String(outward.entryId),
					entryVersion: String(outward.entryVersion),
					day,
					leg: "outbound",
					version: "0",
					start: "08:00",
					end: "08:20",
				}),
			)
		).status,
	).toBe(200);
	await record(day, "14:00", "14:30");
	await record(day, "16:30", "17:00");
	expect(await gaps(day)).toEqual([{ start: "09:50", end: "14:00" }]);
	expect((await add(day, "14:30", "16:30", { gap: "workshop" })).status).toBe(400);
	await record(day, "15:30", "16:00");
	expect(timeline(await mine(day)).overlaps.size).toBe(1);
	expect((await mine(day)).travel).toBe(20);
	// 210 paid minutes plus both drives in the corrected week. Only the first visit and other work remain.
	const total = async (when: string) =>
		(await as(north.engineer, () => data(myWeek, when))).team[0].total;
	expect(await total("2034-11-01")).toBe(210 + 25 + 60);
	expect(await total(day)).toBe(90 + 20 + 90);
});
