import { expect, test } from "vite-plus/test";

import { deleteOrder, deleteOrderTime, getOrder, saveOrderTime } from "#lib/orders/remotes.ts";
import { serveWorkOrder } from "#lib/orders/server/index.ts";
import { hoursSheet, type Leg } from "#modules/workforce/week.ts";
import {
	myWeek,
	getWeek,
	getMonth,
	confirmJourney,
	deleteJourney,
	registerTime,
} from "#modules/workforce/workforce.remote.ts";
import { completeWork } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { undo } from "#routes/office/undo.remote.ts";
import { saveTravelDay } from "#unit/lib/orders/server/travel.test-support.ts";
import {
	as,
	call,
	data,
	north,
	shltr,
	submit,
	value,
	rows,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { pdfTexts } from "#unit/pdf.test-support.ts";
import { drawn } from "#unit/signature.test-support.ts";

const mine = async (day: string) =>
	(await as(north.engineer, () => data(myWeek, day))).team[0].days.find(
		(d) => d.date.toString() === day,
	)!;
const legOf = async (day: string, entryId: number) =>
	(await mine(day)).orders.find((o) => o.id === entryId)!.legs[1];
const key = (day: string, leg: Leg) => ({
	day,
	entryId: String(leg.entryId),
	entryVersion: String(leg.entryVersion),
	leg: leg.leg,
	id: leg.actual ? String(leg.actual.id) : "",
	version: String(leg.actual?.version ?? 0),
});
const confirm = (input: Record<string, unknown>) =>
	as(north.engineer, () => submit(confirmJourney, input));
const reset = (leg: Leg) =>
	as(north.engineer, () =>
		submit(deleteJourney, {
			id: String(leg.actual!.id),
			version: String(leg.actual!.version),
			entryVersion: String(leg.entryVersion),
		}),
	);

test("standalone company travel needs a positive duration or distance and creates no customer time", async () => {
	const day = "2033-02-14";
	const add = (extra: Record<string, unknown>) =>
		as(north.engineer, () => submit(registerTime, { day, ...extra }));
	for (const input of [
		{},
		{ travel: 0, distance: 0 },
		{ travel: 15, start: "09:00" },
		{ minutes: 35, travel: 10, start: "09:00", end: "10:00" },
	])
		expect((await add(input)).status).toBe(400);
	expect((await add({ travel: 15 })).status).toBe(200);
	expect((await add({ distance: 9 })).status).toBe(200);
	expect(await mine(day)).toMatchObject({ work: 0, travel: 15, distance: 9, orders: [] });
});

test("22 minutes and 11 km replace a signed return once in Hours, leaving the signed PDF and service charges alone", async () => {
	const day = "2033-03-07";
	await rows(
		"insert or replace into charge_settings(organization_id,travel,distance) values('org-north',6000,45)",
	);
	const { bosch } = await saveTravelDay(day);
	const { id, number } = bosch.order;
	expect(
		(
			await as(north.engineer, () =>
				submit(completeWork, {
					id: String(id),
					engineerSignature: drawn,
					signature: drawn,
					signerName: "Robin",
				}),
			)
		).status,
	).toBe(200);
	const facts = () =>
		as(north.member, async () => {
			const { totals, order, time, signoff } = await data(getOrder, number);
			const pdf = await serveWorkOrder(String(id));
			return {
				labor: order.laborHours,
				time,
				totals,
				signoff,
				pdf: pdfTexts(new Uint8Array(await pdf.arrayBuffer())),
			};
		});
	const before = await facts();
	expect(before.pdf).toContain("Travel: 40 mins · 27 km");
	expect(before.totals.costs.find((cost) => cost.label === "Service charges")?.items).toMatchObject(
		[
			{ key: "travel", amount: 4000 },
			{ key: "distance", amount: 1215 },
		],
	);
	const read = () => legOf(day, bosch.time[0].id);
	expect(await mine(day)).toMatchObject({ work: 300, travel: 60, distance: 41 });
	const original = key(day, await read());
	expect((await confirm({ ...original, skip: true })).status).toBe(400);
	expect((await confirm(original)).status).toBe(400);
	const input = { ...original, minutes: 22, distance: 11 };
	for (let i = 0; i < 2; i++) expect((await confirm(input)).status).toBe(200);
	expect(await mine(day)).toMatchObject({ work: 300, travel: 67, distance: 43 });
	const entryId = bosch.time[0].id;
	for (const query of [getWeek, getMonth]) {
		const sheet = await as(north.member, () => data(query, day));
		const index = sheet.team.findIndex((w) =>
			w.days.some((d) => d.orders.some((o) => o.id === entryId)),
		);
		expect(sheet.team[index].days.find((d) => d.date.toString() === day)).toMatchObject({
			work: 300,
			travel: 67,
			distance: 43,
		});
		expect(
			hoursSheet(sheet)[index + 1].slice(
				1 + sheet.team[index].days.length,
				4 + sheet.team[index].days.length,
			),
		).toEqual([300, 67, 43]);
	}
	expect(await facts()).toEqual(before);
	const saved = await read();
	expect((await confirm({ ...key(day, saved), distance: 0 })).status).toBe(200);
	expect(await mine(day)).toMatchObject({ travel: 60, distance: 32 });
	expect((await reset(saved)).status).toBe(400);
	expect((await confirm({ ...key(day, saved), minutes: 1 })).status).toBe(400);
	expect(
		(await confirm({ ...key(day, await read()), start: "17:10", end: "17:32", distance: 11 }))
			.status,
	).toBe(200);
	expect(await mine(day)).toMatchObject({ travel: 67, distance: 43 });
	expect((await read()).actual?.startedAt).toBeTruthy();
	expect((await reset(await read())).status).toBe(200);
	expect(await mine(day)).toMatchObject({ travel: 60, distance: 41 });
	expect(await facts()).toEqual(before);
});

test("a declared return survives reopening, can be skipped explicitly and reset without changing the order", async () => {
	const day = "2033-04-04";
	const depot = (org: string) =>
		value<number>(
			"insert into depot(organization_id,name,address,latitude,longitude) values(?,'Company yard','Office road',52,5) returning id",
			[org],
		);
	const base = await depot("org-north");
	const foreign = await depot("org-shltr");
	const { atlas, bosch } = await saveTravelDay(day, false, String(base));
	const orderId = String(bosch.order.id);
	const declare = (depot: number) =>
		as(north.engineer, () =>
			submit(saveOrderTime, {
				orderId,
				day,
				workStart: "",
				workEnd: "",
				travelBackMinutes: 15,
				distanceBack: 9,
				declaredReturn: String(depot),
			}),
		);
	expect((await declare(foreign)).status).toBe(404);
	expect(
		(
			await as(north.engineer, () =>
				submit(completeWork, {
					id: orderId,
					engineerSignature: drawn,
					signature: drawn,
					signerName: "Robin",
				}),
			)
		).status,
	).toBe(200);
	const boschHours = async () => (await mine(day)).orders.find((o) => o.id === bosch.time[0].id);
	expect(await boschHours()).toMatchObject({ travel: 40, distance: 27 });
	const own = async () =>
		(await mine(day)).orders.flatMap((o) => o.legs).find((leg) => leg.declared)!;
	expect((await own()).depot).toBeTruthy();
	const original = key(day, await own());
	expect(
		(await as(shltr.engineer, () => submit(confirmJourney, { ...original, skip: true }))).status,
	).toBe(404);
	await withoutModule("north", "workforce", async () => {
		expect((await confirm({ ...original, skip: true })).status).toBe(404);
	});
	expect((await confirm({ ...original, leg: "outbound", skip: true })).status).toBe(400);
	expect((await confirm({ ...original, skip: true })).status).toBe(200);
	expect(await own()).toMatchObject({
		minutes: 0,
		distance: 0,
		statedMinutes: 15,
		statedDistance: 9,
	});
	expect(await boschHours()).toMatchObject({ travel: 25, distance: 18 });
	const signed = await as(north.member, () => data(getOrder, bosch.order.number));
	expect(signed.time[0]).toMatchObject({ travelBackMinutes: 15, distanceBack: 9 });
	expect(signed.signoff?.signerName).toBe("Robin");
	expect((await reset(await own())).status).toBe(200);
	expect(await boschHours()).toMatchObject({ travel: 40, distance: 27 });
	const owner = (await mine(day)).orders.find((o) => o.id === atlas.time[0].id)!;
	const second = await value<number>(
		"select id from engineer where organization_id='org-north' and id<>? limit 1",
		[atlas.time[0].engineerId],
	);
	const colleague = await value<number>(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,travel_to_minutes)
		values('org-north',?,?,'Another engineer',?,24) returning id`,
		[atlas.order.id, second, day],
	);
	const hidden = {
		...key(day, owner.legs[0]),
		entryId: String(colleague),
		entryVersion: "0",
		minutes: 99,
	};
	expect((await confirm(hidden)).status).toBe(404);
	expect((await mine(day)).orders.map((order) => order.id)).not.toContain(colleague);
	expect((await confirm({ ...key(day, owner.legs[0]), minutes: 22 })).status).toBe(200);
	await rows("update order_time set engineer_id=? where id=?", [second, owner.id]);
	expect((await confirm({ ...key(day, owner.legs[0]), minutes: 99 })).status).toBe(404);
	expect((await mine(day)).standalone).toMatchObject([{ travel: 22, distance: 0 }]);
	const team = await as(north.member, () => data(getWeek, day));
	expect(team.team.find((worker) => worker.id === second)?.days[0].travel).toBe(44);
});

test("removing a visit keeps actual travel once, Undo reattaches it, deleting the time alone detaches it", async () => {
	const day = "2033-05-02";
	const { bosch } = await saveTravelDay(day);
	const entry = bosch.time[0].id;
	const actual = key(day, await legOf(day, entry));
	expect((await confirm({ ...actual, minutes: 22, distance: 11 })).status).toBe(200);
	await rows('update "order" set engineer_id=null where id=?', [bosch.order.id]);
	expect((await mine(day)).orders.find((o) => o.id === entry)?.number).toBeNull();
	const removed = await as(north.member, () => submit(deleteOrder, { id: String(bosch.order.id) }));
	expect(removed.status).toBe(200);
	expect(await mine(day)).toMatchObject({
		travel: 42,
		distance: 25,
		standalone: [{ travel: 22, distance: 11 }],
	});
	const [retained] = (await mine(day)).standalone;
	const removeDetached = () =>
		as(north.engineer, () =>
			submit(deleteJourney, { id: String(retained.id), version: String(retained.version) }),
		);
	expect(
		(await as(north.member, () => call(undo, { token: removed.data!.undo!.token }))).status,
	).toBe(200);
	expect(await mine(day)).toMatchObject({ travel: 67, distance: 43, standalone: [] });
	expect((await removeDetached()).status).toBe(400);
	expect(
		(await as(north.member, () => submit(deleteOrderTime, { id: String(entry) }))).status,
	).toBe(200);
	expect(await mine(day)).toMatchObject({
		travel: 42,
		distance: 25,
		standalone: [{ travel: 22, distance: 11 }],
	});
	expect((await removeDetached()).status).toBe(200);
	expect(await mine(day)).toMatchObject({ travel: 20, distance: 14, standalone: [] });
});

test("an explicit return added or changed on edit follows a corrected day, even across a week boundary", async () => {
	const day = "2033-06-05";
	const next = "2033-06-06";
	const { atlas } = await saveTravelDay(day);
	const entry = atlas.time[0].id;
	const office = await value<number>(
		"insert into depot(organization_id,name,address,latitude,longitude) values('org-north','New office','Road',52,5) returning id",
	);
	const edit = async (when: string, declaredReturn?: string) => {
		const shown = await as(north.member, () => data(getOrder, atlas.order.number));
		expect(
			await as(north.engineer, () =>
				submit(saveOrderTime, {
					orderId: String(atlas.order.id),
					entryId: String(entry),
					version: String(shown.time[0].version),
					day: when,
					workStart: "08:20",
					workEnd: "09:50",
					travelToMinutes: 20,
					distanceTo: 14,
					travelBackMinutes: 15,
					distanceBack: 9,
					declaredReturn,
				}),
			),
		).toMatchObject({ status: 200 });
	};
	await edit(day, "other");
	expect(await legOf(day, entry)).toMatchObject({ declared: true, depot: null });
	await edit(day, String(office));
	expect((await legOf(day, entry)).depot).toBe("New office");
	expect((await confirm({ ...key(day, await legOf(day, entry)), skip: true })).status).toBe(200);
	await edit(next);
	expect(await mine(day)).toMatchObject({ travel: 40, distance: 27, standalone: [] });
	expect(await mine(next)).toMatchObject({ travel: 20, distance: 14, standalone: [] });
	const moved = await legOf(next, entry);
	expect(moved).toMatchObject({
		declared: true,
		depot: "New office",
		actual: { source: "skipped" },
	});
	expect((await confirm({ ...key(next, moved), minutes: 22, distance: 11 })).status).toBe(200);
	await edit(day);
	expect(await mine(day)).toMatchObject({ travel: 82, distance: 52, standalone: [] });
	expect(await mine(next)).toMatchObject({ travel: 0, distance: 0, standalone: [] });
});
