import { expect, test } from "vite-plus/test";

import { timeline } from "#modules/workforce/timeline.ts";
import { hoursSheet } from "#modules/workforce/week.ts";
import {
	myWeek,
	getMonth,
	confirmJourney,
	registerTime,
} from "#modules/workforce/workforce.remote.ts";
import { saveTravelDay } from "#unit/lib/orders/server/travel.test-support.ts";
import { as, data, north, rows, submit, value } from "#unit/lib/server/harness/index.ts";

const mine = async (day: string) =>
	(await as(north.engineer, () => data(myWeek, day))).team[0].days.find(
		(d) => d.date.toString() === day,
	)!;
test.each([false, true])(
	"timeline orders only known intervals and leaves the reference day's 300 minutes intact (split: %s)",
	async (split) => {
		const day = split ? "2034-01-03" : "2034-01-02";
		const { bosch } = await saveTravelDay(day, split);
		const start = await mine(day);
		expect(start).toMatchObject({ work: 300, travel: 60, distance: 41, total: 360 });
		const initial = timeline(start);
		expect(initial.timed.map((e) => e.time.start)).toEqual(
			split ? ["08:20", "10:15", "12:30"] : ["08:20", "10:15"],
		);
		expect(initial.untimed.filter((e) => e.item.kind === "deduction")).toHaveLength(split ? 0 : 1);
		expect(initial.untimed.filter((e) => e.item.kind === "leg")).toHaveLength(3);
		const visit = start.orders.find((o) => o.id === bosch.time[0].id)!;
		const leg = visit.legs[0];
		expect(
			await as(north.engineer, () =>
				submit(confirmJourney, {
					entryId: String(leg.entryId),
					entryVersion: String(leg.entryVersion),
					leg: "outbound",
					day,
					version: "0",
					start: "09:50",
					end: "10:15",
					distance: 18,
				}),
			),
		).toMatchObject({ status: 200 });
		const current = await mine(day);
		const events = timeline(current);
		expect(events.timed.map((e) => e.time.start)).toEqual(
			split ? ["08:20", "09:50", "10:15", "12:30"] : ["08:20", "09:50", "10:15"],
		);
		expect(events.timed[1].item).toMatchObject({
			kind: "leg",
			leg: { minutes: 25, distance: 18, actual: { source: "manual" } },
		});
		expect(events.untimed.filter((e) => e.item.kind === "leg")).toHaveLength(2);
		expect(current.total).toBe(360);
		const sheet = await as(north.member, () => data(getMonth, day));
		const index = sheet.team.findIndex((w) =>
			w.days.some((d) => d.orders.some((o) => o.id === visit.id)),
		);
		expect(hoursSheet(sheet)[index + 1][current.date.day]).toBe(360);
	},
);

test("reassignment hides the order number while untimed labour, travel and corrections stay with the original engineer", async () => {
	const day = "2034-02-13";
	const { atlas } = await saveTravelDay(day);
	const order = atlas.order.id;
	await rows('update "order" set engineer_id=null where id=?', [order]);
	await rows("update order_time set correction_minutes=-10,extra_minutes=5 where order_id=?", [
		order,
	]);
	const tomorrow = "2034-02-14";
	await rows(
		"insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_minutes) select organization_id,order_id,engineer_id,worker_name,?,60 from order_time where order_id=?",
		[tomorrow, order],
	);
	expect(
		await as(north.engineer, () =>
			submit(registerTime, { day, start: "07:00", end: "07:30", travel: 15 }),
		),
	).toMatchObject({ status: 200 });
	const events = timeline(await mine(day));
	expect(events.timed[0].item.kind).toBe("entry");
	expect(events.untimed.some((row) => row.item.kind === "drive")).toBe(true);
	expect(events.timed[1].item).toMatchObject({
		kind: "visit",
		visit: { number: null, minutes: 85, correctionMinutes: -10, extraMinutes: 5 },
	});
	expect(JSON.stringify(events)).not.toContain(atlas.order.number);
	const later = timeline(await mine(tomorrow));
	expect(later.timed).toEqual([]);
	expect(later.untimed[0].item).toMatchObject({
		kind: "visit",
		visit: { minutes: 60, number: null },
	});
	const type = await value<number>(
		"select id from workforce_option where organization_id='org-north' and leave=1 limit 1",
	);
	const away = "2034-02-15";
	await rows(
		`insert into workforce_absence(organization_id,engineer_id,type_id,start,"end",paid,state,minutes)
		values('org-north',?,?,?,?,1,'approved',120)`,
		[atlas.time[0].engineerId, type, away, away],
	);
	expect(timeline(await mine(away)).untimed[0].item).toEqual({ kind: "absence", minutes: 120 });
});

test("keeping a trip with its recorded instants never discloses a depot after reassignment", async () => {
	const day = "2034-03-06";
	const depot = await value<number>(
		"insert into depot(organization_id,name,address,latitude,longitude) values('org-north','Private depot','Road',52,5) returning id",
	);
	const { bosch } = await saveTravelDay(day, false, String(depot));
	const leg = (await mine(day)).orders.find((o) => o.id === bosch.time[0].id)!.legs[1];
	expect(leg.depot).toBe("Private depot");
	expect(
		await as(north.engineer, () =>
			submit(confirmJourney, {
				entryId: String(leg.entryId),
				entryVersion: String(leg.entryVersion),
				leg: "back",
				day,
				version: "0",
				start: "23:50",
				end: "00:15",
			}),
		),
	).toMatchObject({ status: 200 });
	const current = timeline(await mine(day));
	expect(
		current.timed.at(-1)?.time.from.until(current.timed.at(-1)!.time.to).total("minutes"),
	).toBe(25);
	await rows('update "order" set engineer_id=null where id=?', [bosch.order.id]);
	const next = "2034-03-07";
	await rows("update order_time set day=? where order_id=?", [next, bosch.order.id]);
	await rows(
		`insert into workforce_time(organization_id,engineer_id,day,start,"end",minutes,correction_minutes,travel,distance)
 values('org-north',?,?,'08:30','09:00',0,-30,10,5)`,
		[bosch.time[0].engineerId, next],
	);
	const events = timeline(await mine(next));
	expect(events.timed.map((r) => r.time.start)).toEqual(["23:50", "08:30", "10:15"]);
	expect(events.timed[0].item).toMatchObject({ kind: "leg", leg: { depot: null } });
	expect(JSON.stringify(events)).not.toContain("Private depot");
	expect(events.timed[1].item).toMatchObject({
		kind: "entry",
		entry: { minutes: 0, correctionMinutes: -30 },
	});
});
