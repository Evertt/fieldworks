import { expect, test } from "vite-plus/test";

import { getOrder } from "#lib/orders/remotes.ts";
import { serveWorkOrder } from "#lib/orders/server/index.ts";
import { timeTotals } from "#lib/orders/time/time.ts";
import {
	getCharges,
	getTravelAvailability,
	saveCharges,
} from "#modules/charges/settings.remote.ts";
import { completeWork } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { saveTravelDay, travelProposal } from "#unit/lib/orders/server/travel.test-support.ts";
import {
	as,
	call,
	data,
	north,
	south,
	shltr,
	rows,
	value,
	submit,
	organizationId,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { pdfTexts } from "#unit/pdf.test-support.ts";
import { drawn } from "#unit/signature.test-support.ts";

test("service rates are manager-only, isolated, zero by default and seeded for SHLTR", async () => {
	const rates = { travel: 60.01, distance: 0.45, extra: 18, callOut: 25 };
	expect(await as(north.member, () => submit(saveCharges, rates))).toMatchObject({ status: 403 });
	expect((await as(south.owner, () => call(getCharges, undefined))).status).toBe(404);
	expect(await as(shltr.owner, () => data(getCharges, undefined))).toMatchObject({
		travel: 5200,
		distance: 45,
		callOut: 3500,
		extra: 2000,
	});
	expect(await as(north.member, () => data(getCharges, undefined))).toMatchObject({
		travel: 0,
		distance: 0,
		callOut: 0,
		extra: 0,
	});
	const org = organizationId("north");
	const number = "CHARGE-TEST";
	const id = await value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description) select ?,?,id,'repair','quote','normal','Test' from customer where organization_id=? limit 1 returning id`,
		[org, number, org],
	);
	const read = async () => (await as(north.member, () => data(getOrder, number))).totals;
	const before = await read();
	expect(await as(north.owner, () => submit(saveCharges, rates))).toMatchObject({
		status: 303,
		location: "/settings",
	});
	expect((await read()).total).toBe(before.total);
	await rows(
		"insert into order_time(organization_id,order_id,worker_name,day,travel_to_minutes,travel_back_minutes,distance_to,distance_back,extra_minutes) values(?,?,'One','2026-02-01',10,5,8,2,10),(?,?,'Two','2026-02-01',5,10,3,7,5)",
		[org, id, org, id],
	);
	const priced = await read();
	expect(
		priced.costs.find((c) => c.label === "Service charges")?.items?.map((i) => i.amount),
	).toEqual([3001, 900, 2500, 450]);
	expect(priced.total - before.total).toBe(6851);
	expect((await as(shltr.owner, () => data(getCharges, undefined))).travel).toBe(5200);
	await withoutModule("north", "charges", async () =>
		expect((await read()).total).toBe(before.total),
	);
});

test("a save that waited for another's logs what it changed of that one", async () => {
	const saved = (travel: number) =>
		as(shltr.owner, () => submit(saveCharges, { travel, distance: 0, callOut: 0, extra: 0 }));
	await saved(10);
	await Promise.all([saved(20), saved(10)]);
	const log = await rows<{ changes: string }>(
		"select changes from activity where organization_id=? and subject_type='charge_settings' order by id desc limit 2",
		[organizationId("shltr")],
	);
	// Each entry starts where the one before it ended.
	expect(log.map(({ changes }) => (JSON.parse(changes) as { travel: unknown }).travel)).toEqual([
		[2000, 1000],
		[1000, 2000],
	]);
});

test("the crew is charged per entered minute and kilometre, including an explicit passenger zero", async () => {
	const org = organizationId("north");
	const number = "CREW-TRAVEL";
	const id = await value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description) select ?,?,id,'repair','quote','normal','Crew' from customer where organization_id=? limit 1 returning id`,
		[org, number, org],
	);
	expect(
		await as(north.owner, () =>
			submit(saveCharges, { travel: 60, distance: 0.45, extra: 0, callOut: 0 }),
		),
	).toMatchObject({ status: 303 });
	await rows(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,travel_to_minutes,distance_to)
		select organization_id,?,id,name,'2026-12-24',20,14 from engineer where organization_id=? and active=1 limit 2`,
		[id, org],
	);
	const charges = async () => {
		const { totals } = await as(north.member, () => data(getOrder, number));
		return totals.costs.find((c) => c.label === "Service charges")?.items;
	};
	expect(await charges()).toMatchObject([
		{ key: "travel", amount: 4000 },
		{ key: "distance", amount: 1260 },
	]);
	await rows(
		"update order_time set distance_to=0 where id=(select max(id) from order_time where order_id=?)",
		[id],
	);
	expect(await charges()).toMatchObject([
		{ key: "travel", amount: 4000 },
		{ key: "distance", amount: 630 },
	]);
});

test.each([
	{ day: "2026-12-21", split: false },
	{ day: "2026-12-22", split: true },
])(
	"the work orders print and charge 60 minutes and 41 km (split shift: $split)",
	async ({ day, split }) => {
		expect(
			await as(north.owner, () =>
				submit(saveCharges, { travel: 60, distance: 0.45, extra: 0, callOut: 0 }),
			),
		).toMatchObject({ status: 303 });
		const { atlas, bosch } = await saveTravelDay(day, split);
		expect(timeTotals([...atlas.time, ...bosch.time])).toEqual({
			payable: 300,
			travel: 60,
			distance: 41,
		});
		for (const [visit, minutes, km, signoff] of [
			[atlas, 20, 14, { signerName: "Robin Customer", signature: drawn }],
			[bosch, 40, 27, { unsigned: true, unsignedReason: "Nobody was there" }],
		] as const) {
			const id = String(visit.order.id);
			expect(
				await as(north.engineer, () =>
					submit(completeWork, { id, engineerSignature: drawn, ...signoff }),
				),
			).toMatchObject({ status: 200 });
			const pdf = await as(north.member, () => serveWorkOrder(id));
			const travel = pdfTexts(new Uint8Array(await pdf.arrayBuffer())).filter((line) =>
				line.startsWith("Travel:"),
			);
			expect(travel.toSorted()).toEqual(
				visit === bosch && split
					? ["Travel: 15 mins · 9 km", "Travel: 25 mins · 18 km"]
					: [`Travel: ${minutes} mins · ${km} km`],
			);
			const { totals } = await as(north.member, () => data(getOrder, visit.order.number));
			expect(totals.costs.find((c) => c.label === "Service charges")?.items).toMatchObject([
				{ key: "travel", amount: minutes * 100 },
				{ key: "distance", amount: km * 45 },
			]);
		}
	},
);

test("replaying an assisted travel-only save charges the journey once", async () => {
	await as(north.owner, () =>
		submit(saveCharges, { travel: 60, distance: 0.45, extra: 0, callOut: 0 }),
	);
	const { send, number } = await travelProposal("TRAVEL-ONCE");
	expect((await send()).status).toBe(200);
	expect((await send()).status).toBe(200);
	const { totals } = await as(north.member, () => data(getOrder, number));
	expect(totals.costs.find((c) => c.label === "Service charges")?.items).toMatchObject([
		{ key: "travel", amount: 2000 },
		{ key: "distance", amount: 630 },
	]);
});

test("a manager can opt into company travel only while Hours can record it", async () => {
	const available = () => as(north.owner, () => data(getTravelAvailability, undefined));
	const set = (companyTravel: "hours" | "order") =>
		as(north.owner, () =>
			submit(saveCharges, { travel: 60, distance: 1, extra: 0, callOut: 25, companyTravel }),
		);
	const read = async () =>
		(await as(north.member, () => data(getCharges, undefined))).companyTravel;
	expect(await available()).toBe(true);
	expect(await read()).toBe(false);
	await withoutModule("north", "workforce", async () => {
		expect(await available()).toBe(false);
		expect((await set("hours")).status).toBe(400);
		expect(await read()).toBe(false);
	});
	expect((await set("hours")).status).toBe(303);
	expect(await read()).toBe(true);
	expect((await set("order")).status).toBe(303);
	expect(await read()).toBe(false);
});
