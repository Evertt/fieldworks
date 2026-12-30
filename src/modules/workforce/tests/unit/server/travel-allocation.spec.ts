import { afterEach, expect, test } from "vite-plus/test";

import { deleteOrderTime, getOrder, saveOrderTime } from "#lib/orders/remotes.ts";
import { timeTotals } from "#lib/orders/time/time.ts";
import {
	confirmJourney,
	deleteJourney,
	getWeek,
	myWeek,
} from "#modules/workforce/workforce.remote.ts";
import {
	checkAssistedTime,
	saveAssistedTime,
} from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { getMyJourney } from "#routes/(mobile)/(engineer)/my/journey.remote.ts";
import { travelProposal } from "#unit/lib/orders/server/travel.test-support.ts";
import {
	as,
	data,
	north,
	rows,
	south,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

const policy = (companyTravel: "hours" | "order") =>
	rows(
		"insert or replace into charge_settings(organization_id,travel,distance,call_out,company_travel) values('org-north',6000,100,2500,?)",
		[companyTravel === "hours" ? 1 : 0],
	);

// These tests all need today's same two orders to exercise the fresh previous-site check.
afterEach(async () => {
	await rows(
		"delete from workforce_journey where organization_id='org-north' and company_minutes is not null",
	);
	await rows(
		`delete from "order" where organization_id='org-north' and number in ('ATLAS-ALLOCATION','BOSCH-ALLOCATION')`,
	);
	await rows("delete from charge_settings where organization_id='org-north'");
});

async function route() {
	const next = await travelProposal("BOSCH-ALLOCATION");
	const { day, orderId } = next.input;
	const previous = await value<number>(
		`insert into "order"(organization_id,number,customer_id,engineer_id,type,status,priority,description,completed_at)
        select o.organization_id,'ATLAS-ALLOCATION',s.customer_id,o.engineer_id,'repair','completed','normal','Atlas',unixepoch()
        from "order" o join customer_site s on s.organization_id=o.organization_id and s.customer_id<>o.customer_id
        where o.id=? limit 1 returning id`,
		[next.id],
	);
	const site = await value<number>(
		`insert into order_site(organization_id,order_id,customer_id,site_id)
        select o.organization_id,o.id,o.customer_id,s.id from "order" o join customer_site s on s.customer_id=o.customer_id where o.id=? limit 1 returning site_id`,
		[previous],
	);
	await rows(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_start,work_end,work_minutes,travel_to_minutes,distance_to)
        select organization_id,id,engineer_id,'Test',?,'08:20','09:50',90,20,14 from "order" where id=?`,
		[day, previous],
	);
	const read = () => as(north.engineer, () => data(getMyJourney, orderId));
	expect((await read()).previous?.site.id).toBe(site);
	const input = {
		...next.input,
		previousSiteId: String(site),
		travelToMinutes: 25,
		distanceTo: 18,
		workStart: "10:15",
		workEnd: "14:15",
		breakMinutes: 30,
		travelBackMinutes: 15,
		distanceBack: 9,
	};
	const arrival = () => as(north.member, () => data(getOrder, next.number));
	const hours = async () =>
		(await as(north.engineer, () => data(myWeek, day))).team[0].days.find(
			(d) => d.date.toString() === day,
		)!;
	return { ...next, input, read, arrival, hours, previous };
}

test.each(["order", "hours"] as const)(
	"the reference day counts travel exactly once under %s",
	async (choice) => {
		const { input, read, arrival, hours } = await route();
		expect((await read()).travelPolicy).toBe("order");
		await policy(choice);
		expect((await read()).travelPolicy).toBe(choice);
		const send = () =>
			as(north.engineer, () => submit(saveAssistedTime, { ...input, travelPolicy: choice }));
		expect((await send()).status).toBe(200);
		expect((await send()).status).toBe(200);
		const atlas = await as(north.member, () => data(getOrder, "ATLAS-ALLOCATION"));
		const bosch = await arrival();
		const company = choice === "hours";
		expect(timeTotals([...atlas.time, ...bosch.time])).toMatchObject(
			company ? { travel: 35, distance: 23 } : { travel: 60, distance: 41 },
		);
		expect(bosch.time).toMatchObject([
			{
				outboundAllocation: choice,
				travelToMinutes: company ? 0 : 25,
				distanceTo: company ? 0 : 18,
				travelBackMinutes: 15,
				distanceBack: 9,
			},
		]);
		expect(
			bosch.totals.costs.find((cost) => cost.label === "Service charges")?.items,
		).toMatchObject([
			{ key: "travel", amount: company ? 1500 : 4000 },
			{ key: "distance", amount: company ? 900 : 2700 },
			{ key: "callOut", amount: 2500 },
		]);
		expect(await hours()).toMatchObject({ work: 300, travel: 60, distance: 41 });
		await policy(company ? "order" : "hours");
		expect((await send()).status).toBe(200);
		expect((await arrival()).time).toEqual(bosch.time);
		expect(await hours()).toMatchObject({ work: 300, travel: 60, distance: 41 });
	},
);

test("a stale policy, missing Hours writer or different previous site refuses the whole save and retry works", async () => {
	const { input, check, arrival, hours, read } = await route();
	const draft = { ...input, travelPolicy: "hours" };
	const send = () => as(north.engineer, () => submit(saveAssistedTime, draft));
	expect((await send()).status).toBe(400);
	await policy("hours");
	expect(
		(await as(north.engineer, () => submit(saveOrderTime, { ...input, travelPolicy: "order" })))
			.status,
	).toBe(400);
	await withoutModule("north", "workforce", async () => {
		expect((await read()).travelPolicy).toBe("order");
		expect((await send()).status).toBe(400);
	});
	await withoutModule("north", "charges", async () => expect((await send()).status).toBe(400));
	const foreign = await value<number>(
		"select id from customer_site where organization_id='org-south' limit 1",
	);
	expect(
		(
			await as(north.engineer, () =>
				submit(saveAssistedTime, { ...draft, previousSiteId: String(foreign) }),
			)
		).status,
	).toBe(400);
	expect((await as(south.engineer, () => submit(saveAssistedTime, draft))).status).toBe(404);
	// Destination validation follows the two inserts. Its refusal rolls both back.
	expect(
		(
			await as(north.engineer, () =>
				submit(saveAssistedTime, { ...draft, declaredReturn: "2147483647" }),
			)
		).status,
	).toBe(404);
	expect(
		await value(
			"select count(*) from workforce_journey where organization_id='org-north' and source='company'",
		),
	).toBe(0);
	expect((await arrival()).time).toEqual([]);
	expect(await hours()).toMatchObject({ travel: 20, distance: 14 });
	expect(await as(north.engineer, () => data(checkAssistedTime, check))).toBe(false);
	expect((await send()).status).toBe(200);
	expect(await hours()).toMatchObject({ travel: 60, distance: 41 });
});

test("a manual company leg keeps a passenger's explicit zero and resets to the accepted Hours figures", async () => {
	const { input, arrival, hours } = await route();
	await policy("hours");
	const draft = { ...input, travelPolicy: "hours", distanceTo: 0 };
	expect((await as(north.engineer, () => submit(saveOrderTime, draft))).status).toBe(200);
	const [entry] = (await arrival()).time;
	const leg = async () => (await hours()).orders.find((o) => o.id === entry.id)!.legs[0];
	expect(
		(
			await as(north.engineer, () =>
				submit(saveOrderTime, {
					orderId: input.orderId,
					day: input.day,
					entryId: String(entry.id),
					version: String(entry.version),
					workStart: input.workStart,
					workEnd: input.workEnd,
					travelToMinutes: 25,
				}),
			)
		).status,
	).toBe(400);
	const accepted = await leg();
	expect(accepted.actual).toMatchObject({ source: "company", minutes: 25, distance: 0 });
	const key = {
		day: input.day,
		entryId: String(entry.id),
		entryVersion: String(accepted.entryVersion),
		leg: "outbound",
		id: String(accepted.actual!.id),
	};
	expect(
		(
			await as(north.engineer, () =>
				submit(confirmJourney, { ...key, version: String(accepted.actual!.version), distance: 4 }),
			)
		).status,
	).toBe(200);
	const changed = await leg();
	expect(changed).toMatchObject({ minutes: 25, distance: 4 });
	expect(
		(
			await as(north.engineer, () =>
				submit(deleteJourney, { ...key, version: String(changed.actual!.version) }),
			)
		).status,
	).toBe(200);
	expect((await leg()).actual).toMatchObject({ source: "company", minutes: 25, distance: 0 });
	expect((await arrival()).time).toEqual([entry]);
});

test("a standalone drive never triggers call-out, duplicates on retry or counts twice when work follows", async () => {
	const { input, arrival, hours } = await route();
	await policy("hours");
	const draft = {
		...input,
		travelPolicy: "hours",
		workStart: "",
		workEnd: "",
		breakMinutes: 0,
		travelBackMinutes: 0,
		distanceBack: 0,
	};
	for (let i = 0; i < 2; i++)
		expect((await as(north.engineer, () => submit(saveAssistedTime, draft))).status).toBe(200);
	const job = await arrival();
	expect(job.time).toEqual([]);
	expect(job.totals.costs.find((cost) => cost.label === "Service charges")).toBeUndefined();
	expect(await hours()).toMatchObject({
		travel: 45,
		distance: 32,
		standalone: [{ travel: 25, distance: 18 }],
	});
	const manual = (data: Record<string, unknown>) =>
		as(north.engineer, () => submit(saveOrderTime, data));
	const [standalone] = (await hours()).standalone;
	expect((await manual(draft)).status).toBe(200);
	expect((await manual({ ...draft, travelToMinutes: 35 })).status).toBe(400);
	expect(await hours()).toMatchObject({
		travel: 45,
		distance: 32,
		standalone: [{ id: standalone.id }],
	});
	const addWork = () => manual({ ...input, travelPolicy: "hours" });
	await policy("order");
	expect((await manual({ ...input, travelPolicy: "order" })).status).toBe(400);
	await policy("hours");
	expect((await addWork()).status).toBe(200);
	const [entry] = (await arrival()).time;
	const check = async () => {
		const day = await hours();
		expect(day).toMatchObject({ travel: 60, distance: 41, standalone: [] });
		expect(day.orders.some((o) => o.legs[0].actual?.id === standalone.id)).toBe(true);
	};
	await check();
	expect(
		(
			await as(north.engineer, () =>
				submit(deleteOrderTime, { id: String(entry.id), version: String(entry.version) }),
			)
		).status,
	).toBe(200);
	expect(await hours()).toMatchObject({
		travel: 45,
		distance: 32,
		standalone: [{ id: standalone.id }],
	});
	const unclassified = { ...input, previousSiteId: undefined };
	await policy("order");
	expect((await manual({ ...input, travelPolicy: "order" })).status).toBe(400);
	expect((await manual(unclassified)).status).toBe(400);
	expect((await as(north.member, () => submit(saveOrderTime, unclassified))).status).toBe(400);
	await policy("hours");
	expect((await manual(unclassified)).status).toBe(400);
	expect((await addWork()).status).toBe(200);
	await check();
	// A conflicting second linked drive fails after the order row was inserted.
	expect((await manual({ ...input, laborBasis: undefined, travelPolicy: "hours" })).status).toBe(
		400,
	);
	expect((await arrival()).time).toHaveLength(1);
	await check();
});

test("a legacy drive stays on the order with an office review until the office confirms", async () => {
	const { input, arrival } = await route();
	await policy("hours");
	const old = { ...input, previousSiteId: undefined };
	expect((await as(north.engineer, () => submit(saveOrderTime, old))).status).toBe(200);
	const [entry] = (await arrival()).time;
	expect(entry).toMatchObject({
		travelToMinutes: 25,
		distanceTo: 18,
		outboundAllocation: "review",
	});
	expect(
		(
			await as(north.member, () =>
				submit(saveOrderTime, {
					...old,
					breakMinutes: 35,
					laborBasis: undefined,
					entryId: String(entry.id),
					version: String(entry.version),
				}),
			)
		).status,
	).toBe(200);
	const [edited] = (await arrival()).time;
	expect(edited.outboundAllocation).toBe("review");
	const office = (changes: Record<string, unknown>) =>
		as(north.member, () =>
			submit(saveOrderTime, {
				...old,
				laborBasis: undefined,
				entryId: String(entry.id),
				version: String(edited.version),
				...changes,
			}),
		);
	expect((await office({ travelToMinutes: 0, distanceTo: 0 })).status).toBe(400);
	expect((await office({ confirmOutbound: true })).status).toBe(200);
	expect((await arrival()).time[0].outboundAllocation).toBe("order");
});

test("adding an unclassified drive by editing work alerts the office under company travel", async () => {
	const { input, arrival } = await route();
	await policy("hours");
	const work = { ...input, previousSiteId: undefined, travelToMinutes: 0, distanceTo: 0 };
	expect((await as(north.engineer, () => submit(saveOrderTime, work))).status).toBe(200);
	const [entry] = (await arrival()).time;
	expect(entry.outboundAllocation).toBeUndefined();
	expect(
		(
			await as(north.engineer, () =>
				submit(saveOrderTime, {
					...work,
					entryId: String(entry.id),
					version: String(entry.version),
					laborBasis: undefined,
					travelToMinutes: 25,
					distanceTo: 18,
				}),
			)
		).status,
	).toBe(200);
	expect((await arrival()).time[0].outboundAllocation).toBe("review");
});

test("a standalone drive cannot be charged again by editing work that had no outbound travel", async () => {
	const { input, arrival, hours } = await route();
	await policy("hours");
	const save = (draft: Record<string, unknown>) =>
		as(north.engineer, () => submit(saveOrderTime, draft));
	expect(
		(
			await save({
				...input,
				travelPolicy: "hours",
				workStart: "",
				workEnd: "",
				breakMinutes: 0,
				travelBackMinutes: 0,
				distanceBack: 0,
			})
		).status,
	).toBe(200);
	const work = { ...input, previousSiteId: undefined, travelToMinutes: 0, distanceTo: 0 };
	expect((await save(work)).status).toBe(200);
	const [entry] = (await arrival()).time;
	const before = await hours();
	expect(before).toMatchObject({
		travel: 60,
		distance: 41,
		standalone: [{ travel: 25, distance: 18 }],
	});
	expect(
		(
			await save({
				...input,
				previousSiteId: undefined,
				laborBasis: undefined,
				entryId: String(entry.id),
				version: String(entry.version),
			})
		).status,
	).toBe(400);
	expect(await hours()).toEqual(before);
	expect((await arrival()).time).toEqual([entry]);
});

test("office day corrections and reassignment preserve the drive once, with its original driver", async () => {
	const { input, arrival, hours } = await route();
	await policy("hours");
	expect(
		(await as(north.engineer, () => submit(saveOrderTime, { ...input, travelPolicy: "hours" })))
			.status,
	).toBe(200);
	const [original] = (await arrival()).time;
	const driver = original.engineerId!;
	const colleague = await value<number>(
		"select id from engineer where organization_id='org-north' and active=1 and id<>? limit 1",
		[driver],
	);
	const day = Temporal.PlainDate.from(input.day).add({ days: 10 }).toString();
	const sheet = async () => (await as(north.member, () => data(getWeek, day))).team;
	const moved = async () =>
		(await sheet())
			.find((worker) => worker.id === driver)!
			.days.find((d) => d.date.toString() === day)!;
	const change = async (engineerId: number) => {
		const [entry] = (await arrival()).time;
		return as(north.member, () =>
			submit(saveOrderTime, {
				...input,
				previousSiteId: undefined,
				day,
				engineerId: String(engineerId),
				laborBasis: undefined,
				entryId: String(entry.id),
				version: String(entry.version),
				travelToMinutes: 0,
				distanceTo: 0,
			}),
		);
	};
	const [leg] = (await hours()).orders.find((o) => o.id === original.id)!.legs;
	await withoutModule("north", "workforce", async () =>
		expect((await change(driver)).status).toBe(400),
	);
	expect((await change(driver)).status).toBe(200);
	expect(await hours()).toMatchObject({ travel: 20, distance: 14 });
	expect((await moved()).orders.find((o) => o.id === original.id)?.legs[0].actual).toMatchObject({
		id: leg.actual!.id,
		minutes: 25,
		distance: 18,
	});
	expect((await change(colleague)).status).toBe(200);
	expect(await hours()).toMatchObject({ travel: 20, distance: 14 });
	expect(await moved()).toMatchObject({
		travel: 25,
		distance: 18,
		standalone: [{ id: leg.actual!.id, travel: 25, distance: 18 }],
	});
	const other = (await sheet())
		.find((worker) => worker.id === colleague)!
		.days.find((d) => d.date.toString() === day)!;
	expect(other.orders.find((o) => o.id === original.id)).toMatchObject({ travel: 15, distance: 9 });
	expect((await arrival()).time[0].outboundAllocation).toBeUndefined();
	const repeat = {
		...input,
		previousSiteId: undefined,
		laborBasis: undefined,
		engineerId: String(driver),
		day,
	};
	expect((await as(north.member, () => submit(saveOrderTime, repeat))).status).toBe(400);
});
