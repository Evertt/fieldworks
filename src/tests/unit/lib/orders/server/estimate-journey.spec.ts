import { TRAVEL_HISTORY_TENANTS, VALHALLA_TENANTS } from "$app/env/private";
import { afterEach, beforeAll, expect, test, vi } from "vite-plus/test";

import { currentDay, startOfDay } from "#lib/dates.ts";
import * as history from "#lib/orders/server/distance-history.ts";
import { validatedLegKey } from "#lib/orders/server/journey.ts";
import { noteOwner } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import {
	estimateJourney,
	getMyJourney,
	travelPlaces,
} from "#routes/(mobile)/(engineer)/my/journey.remote.ts";
import { contactOf, engineerIdOf } from "#unit/lib/server/access/support.ts";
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
import { tenantDump } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
const actor = north.engineer;
const colleague = { ...actor, email: "route.shift@north.harness.example" };
let orderId: number,
	prior: number,
	siteId: number,
	previousSiteId: number,
	depot: number,
	southern: number;

beforeAll(async () => {
	const contact = await contactOf(north.customer);
	await rows("update portal_contact set all_sites=0 where id=?", [contact.id]);
	const worker = await engineerIdOf(actor);
	const day = await as(actor, () => currentDay());
	const midnight = await as(actor, () => startOfDay(day).epochMilliseconds / 1000);
	const job = async (name: string, latitude: number) => {
		const site = await value<number>(
			"insert into customer_site(organization_id,customer_id,name,address,city,country,latitude,longitude) values(?,?,?,'Test street','Test','NL',?,5) returning id",
			[org, contact.customerId, name, latitude],
		);
		const id = await value<number>(
			`insert into "order"(organization_id,customer_id,number,description,type,priority,status,engineer_id,scheduled_for,scheduled_until)
			values (?,?,?,'Repair','repair','normal','in_progress',?,?,?) returning id`,
			[org, contact.customerId, name, worker, midnight, midnight + 150000],
		);
		await rows(
			"insert into order_site(organization_id,order_id,customer_id,site_id) values(?,?,?,?)",
			[org, id, contact.customerId, site],
		);
		return [id, site];
	};
	[orderId, siteId] = await job("Bosch", 52.2);
	[prior, previousSiteId] = await job("Atlas", 52.1);
	await rows(`update "order" set status='completed',completed_at=? where id=?`, [
		midnight + 43200,
		prior,
	]);
	await rows(
		"insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_start,work_end,work_minutes) values(?,?,?,'Test',?,'11:00','12:00',60)",
		[org, prior, worker, day.toString()],
	);
	const office = (tenant: string) =>
		value<number>(
			"insert into depot(organization_id,name,address,latitude,longitude) values(?,'Office','Office road',52,5) returning id",
			[tenant],
		);
	depot = await office(org);
	southern = await office(organizationId("south"));
});

afterEach(() => {
	VALHALLA_TENANTS.length = 0;
	TRAVEL_HISTORY_TENANTS.length = 0;
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

/** Also what the schema refuses. */
const request = (fields: Record<string, unknown> = {}) =>
	({ orderId, day: currentDay(), siteId, owner: noteOwner(), ...fields }) as Parameters<
		typeof estimateJourney
	>[0];
const estimate = (fields: Record<string, unknown> = {}) =>
	as(actor, () => data(estimateJourney, request(fields)));
const journey = () => as(actor, () => data(getMyJourney, String(orderId)));
const validate = (key: string, direction: "outbound" | "back" = "outbound") =>
	as(actor, () => db.transaction((tx) => validatedLegKey(tx, orderId, direction, key)));

function enable() {
	VALHALLA_TENANTS.push(org);
	const post = vi.fn(async (_url: string, init: RequestInit & { body: string }) => {
		const {
			locations: [{ lat: from }, { lat: to }],
		} = JSON.parse(init.body);
		const length = from === 52 ? 14 : from === 52.1 ? (to === 52 ? 16 : 18) : 9;
		return Response.json({
			trip: { status: 0, units: "kilometers", summary: { length, time: length * 60 } },
		});
	});
	vi.stubGlobal("fetch", post);
	return post;
}

const blank = { estimate: null, key: null };

test("a private origin can still have a depot return, but no arbitrary site, pin, operator or shift is accepted", async () => {
	const post = enable();
	const propose = (who = actor, overrides: Record<string, unknown> = {}) =>
		as(who, () => call(estimateJourney, request({ fromDepot: depot, ...overrides })));
	for (const person of [north.customer, north.member])
		expect(await propose(person)).toMatchObject({ status: 403 });
	for (const person of [south.engineer, colleague])
		expect(await propose(person)).toMatchObject({ status: 404 });
	for (const input of [
		{ owner: "another" },
		{ day: (await journey()).day.subtract({ days: 1 }) },
		{ latitude: 51 },
		{ fromDepot: "home" },
		{ fromDepot: depot, previousSiteId },
		{ toDepot: depot },
	])
		expect(await propose(actor, input)).toMatchObject({ status: 400 });
	const other = await engineerIdOf(colleague);
	await rows("insert into order_colleague(organization_id,order_id,engineer_id) values(?,?,?)", [
		org,
		orderId,
		other,
	]);
	await rows(
		"insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) values(?,?,?,1,1)",
		[org, orderId, other],
	);
	expect(await propose(colleague)).toMatchObject({ status: 404 });
	expect((await as(colleague, () => data(getMyJourney, String(orderId)))).estimates).toBe(false);
	for (const fields of [
		{ fromDepot: southern },
		{ toDepot: southern },
		{ fromDepot: depot, siteId: previousSiteId },
		{ previousSiteId: siteId },
	])
		expect(await estimate(fields)).toEqual(blank);
	expect(post).not.toHaveBeenCalled();
	expect(await estimate({ toDepot: depot })).toEqual({
		...blank,
		estimate: { metres: 9000, seconds: 540, source: "road" },
	});
});

test("road estimates run separately in each direction and change no stored facts", async () => {
	const post = enable();
	const fallback = vi.spyOn(history, "historicalDistance").mockResolvedValue(17);
	TRAVEL_HISTORY_TENANTS.push(org);
	const before = await tenantDump(org);
	const visit = { orderId: prior, siteId: previousSiteId };
	const there = await estimate({ ...visit, fromDepot: depot });
	const back = await estimate({ ...visit, toDepot: depot });
	expect(there.estimate).toEqual({ metres: 14000, seconds: 840, source: "road" });
	expect(back.estimate).toEqual({ metres: 16000, seconds: 960, source: "road" });
	expect(back.key).not.toEqual(there.key);
	const drive = await withoutModule("north", "map", () => estimate({ previousSiteId }));
	expect(drive.estimate).toEqual({ metres: 18000, seconds: 1080, source: "road" });
	expect(fallback).not.toHaveBeenCalled();
	expect(JSON.stringify(drive)).not.toContain("52.1");
	expect(JSON.parse(post.mock.calls.at(-1)![1].body).locations).toEqual([
		{ lat: 52.1, lon: 5, search_cutoff: 250 },
		{ lat: 52.2, lon: 5, search_cutoff: 250 },
	]);
	expect(await tenantDump(org)).toEqual(before);
});

test("history needs separate consent, works without routing, and rejects stale evidence and the wrong leg", async () => {
	const fallback = vi.spyOn(history, "historicalDistance").mockResolvedValue(18);
	expect((await journey()).estimates).toBe(false);
	expect(await estimate({ fromDepot: depot })).toEqual(blank);
	expect(fallback).not.toHaveBeenCalled();
	TRAVEL_HISTORY_TENANTS.push(org);
	expect((await journey()).estimates).toBe(true);
	const result = await estimate({ previousSiteId });
	expect(result.estimate).toEqual({ metres: 18000, seconds: null, source: "history" });
	const key = result.key!;
	expect(fallback).toHaveBeenCalledWith(key);
	expect(await validate(key)).toBe(key);
	expect(await validate(key, "back")).toBeNull();
	expect(await validate("broken")).toBeNull();
	const back = (await estimate({ toDepot: depot })).key!;
	expect(await validate(back, "back")).toBe(back);
	await rows("update depot set address='Other address' where id=?", [depot]);
	expect(await validate(back, "back")).toBeNull();
	await rows("update customer_site set longitude=5.1 where id=?", [previousSiteId]);
	try {
		expect(await validate(key)).toBeNull();
		expect((await estimate({ previousSiteId })).key).not.toBe(key);
	} finally {
		await rows("update customer_site set longitude=5 where id=?", [previousSiteId]);
	}
});

test("a coincident pin creates no journey, a missing pin still allows independent history", async () => {
	const post = enable();
	TRAVEL_HISTORY_TENANTS.push(org);
	const fallback = vi.spyOn(history, "historicalDistance").mockResolvedValue(15);
	try {
		await rows("update customer_site set latitude=52 where id=?", [siteId]);
		expect(await estimate({ fromDepot: depot })).toEqual(blank);
		expect(fallback).not.toHaveBeenCalled();
		await rows("update customer_site set latitude=null,longitude=null where id=?", [siteId]);
		expect((await estimate({ fromDepot: depot })).estimate).toEqual({
			metres: 15000,
			seconds: null,
			source: "history",
		});
		expect(post).not.toHaveBeenCalled();
	} finally {
		await rows("update customer_site set latitude=52.2,longitude=5 where id=?", [siteId]);
	}
});

test("an unavailable road falls through to history, a pin moved while waiting discards the answer", async () => {
	const post = enable();
	TRAVEL_HISTORY_TENANTS.push(org);
	vi.spyOn(history, "historicalDistance").mockResolvedValue(21);
	const logged = vi.spyOn(console, "error").mockReturnValue();
	post.mockRejectedValueOnce(new Error("offline"));
	expect((await estimate({ fromDepot: depot })).estimate).toEqual({
		metres: 21000,
		seconds: null,
		source: "history",
	});
	expect(logged).toHaveBeenCalledExactlyOnceWith("A road route couldn't be looked up:", "network");
	post.mockImplementationOnce(async () => {
		await rows("update customer_site set latitude=52.3 where id=?", [siteId]);
		return Response.json({
			trip: { status: 0, units: "kilometers", summary: { length: 14, time: 600 } },
		});
	});
	try {
		expect(await estimate({ fromDepot: depot })).toEqual(blank);
	} finally {
		await rows("update customer_site set latitude=52.2 where id=?", [siteId]);
	}
});

test("one failed direction keeps the independent return and a reassigned order loses a pending result", async () => {
	const post = enable();
	await rows("update customer_site set latitude=52.4 where id=?", [siteId]);
	const worker = await engineerIdOf(actor);
	vi.spyOn(console, "error").mockReturnValue();
	try {
		post.mockRejectedValueOnce(new Error("offline"));
		expect((await estimate({ fromDepot: depot })).estimate).toBeNull();
		expect((await estimate({ toDepot: depot })).estimate?.metres).toBe(9000);
		post.mockImplementationOnce(async () => {
			await rows('update "order" set engineer_id=null where id=?', [orderId]);
			return Response.json({
				trip: { status: 0, units: "kilometers", summary: { length: 14, time: 600 } },
			});
		});
		expect(
			await as(actor, () => call(estimateJourney, request({ fromDepot: depot }))),
		).toMatchObject({
			status: 404,
		});
	} finally {
		await rows('update "order" set engineer_id=? where id=?', [worker, orderId]);
		await rows("update customer_site set latitude=52.2 where id=?", [siteId]);
	}
});

test("private travel gets authorized business pins only, independently of Map", async () => {
	const query = (action: "depart" | "start", who = actor, extra = {}) =>
		as(who, () => call(travelPlaces, { owner: noteOwner(), orderId, action, ...extra }));
	const pins = (action: "depart" | "start") =>
		as(actor, () => data(travelPlaces, { owner: noteOwner(), orderId, action }));
	expect(await pins("start")).toEqual([]);
	const post = enable();
	VALHALLA_TENANTS.push(organizationId("south"));
	expect((await query("start", south.engineer)).status).toBe(404);
	expect((await query("start", actor, { latitude: 52 })).status).toBe(400);
	expect(
		await as(actor, () => data(travelPlaces, { owner: "changed", orderId, action: "start" })),
	).toEqual([]);
	expect(await pins("depart")).toEqual([]);
	await rows("update \"order\" set status='on_the_way' where id=?", [orderId]);
	try {
		expect(await pins("start")).toEqual([
			{ kind: "site", id: siteId, latitude: 52.2, longitude: 5 },
		]);
		expect(await pins("depart")).toEqual(
			expect.arrayContaining([
				{ kind: "previous", id: previousSiteId, latitude: 52.1, longitude: 5 },
				{ kind: "depot", id: depot, latitude: 52, longitude: 5 },
			]),
		);
		expect(await pins("depart")).not.toContainEqual(
			expect.objectContaining({ kind: "depot", id: southern }),
		);
		expect(post).not.toHaveBeenCalled();
	} finally {
		await rows("update \"order\" set status='in_progress' where id=?", [orderId]);
	}
});
