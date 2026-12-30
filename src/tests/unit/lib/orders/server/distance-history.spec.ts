import { TRAVEL_HISTORY_TENANTS } from "$app/env/private";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vite-plus/test";

import { currentDay } from "#lib/dates.ts";
import { deleteOrderTime, saveOrderTime } from "#lib/orders/remotes.ts";
import { historicalDistance } from "#lib/orders/server/distance-history.ts";
import { noteOwner } from "#lib/server/auth/index.ts";
import { estimateJourney } from "#routes/(mobile)/(engineer)/my/journey.remote.ts";
import { engineerIdOf } from "#unit/lib/server/access/support.ts";
import {
	as,
	data,
	north,
	organizationId,
	rows,
	south,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";
import { day, freezeNow } from "#unit/temporal-support.ts";

const org = organizationId("north");
const actor = north.engineer;
const colleague = { ...actor, email: "passenger@north.harness.example" };
const first = day("2026-09-01");
let orderId: string;
let depot: number, siteId: number;
let outbound: string, back: string;

type Leg = { fromDepot: number } | { previousSiteId: number } | { toDepot: number };
const estimate = (leg: Leg = { fromDepot: depot }) =>
	as(actor, () =>
		data(estimateJourney, {
			orderId: Number(orderId),
			owner: noteOwner(),
			day: currentDay(),
			siteId,
			...leg,
		}),
	);

beforeAll(async () => {
	orderId = String(
		await value(`select id from "order" where engineer_id=? and status='in_progress' limit 1`, [
			await engineerIdOf(actor),
		]),
	);
	depot = await value<number>(
		"insert into depot(organization_id,name,address,latitude,longitude) values(?, 'Base', 'Depot 1',52,5) returning id",
		[org],
	);
	await rows("delete from order_site where order_id=?", [orderId]);
	siteId = await value<number>(
		`insert into order_site(organization_id,order_id,customer_id,site_id)
		select o.organization_id,o.id,o.customer_id,s.id from "order" o join customer_site s on s.customer_id=o.customer_id where o.id=? limit 1 returning site_id`,
		[orderId],
	);
	await rows("insert into order_colleague(organization_id,order_id,engineer_id) values(?,?,?)", [
		org,
		orderId,
		await engineerIdOf(colleague),
	]);
});

beforeEach(async () => {
	TRAVEL_HISTORY_TENANTS.push(org, organizationId("south"));
	advance(0);
	outbound = (await estimate()).key!;
	back = (await estimate({ toDepot: depot })).key!;
});

afterEach(async () => {
	TRAVEL_HISTORY_TENANTS.length = 0;
	vi.restoreAllMocks();
	await rows("delete from order_time where order_id=?", [orderId]);
});

function advance(days: number) {
	const date = first.add({ days });
	freezeNow(date.toZonedDateTime({ timeZone: "Europe/Amsterdam", plainTime: "12:00" }).toInstant());
	return date.toString();
}
function trip(days: number, distanceTo: number, more: Record<string, unknown> = {}) {
	return {
		orderId,
		day: advance(days),
		workStart: "",
		workEnd: "",
		travelToMinutes: 20,
		distanceTo,
		manualTo: outbound,
		...more,
	};
}
async function save(fields: ReturnType<typeof trip>, who = actor) {
	expect(await as(who, () => submit(saveOrderTime, fields))).toMatchObject({ status: 200 });
}
const count = () => value<number>("select count(*) from manual_distance");
const history = (key = outbound, who = actor) => as(who, () => historicalDistance(key));

test("independent drives on this engineer's accessible orders, in one tenant and direction", async () => {
	await save(trip(0, 17));
	await save(trip(1, 18));
	await save(trip(1, 18));
	expect(await history()).toBeNull();
	await save(trip(2, 18));
	expect(await history()).toBe(18);
	expect(await history(back)).toBeNull();
	expect((await estimate()).estimate).toEqual({ metres: 18_000, seconds: null, source: "history" });
	await rows("update depot set latitude=53 where id=?", [depot]);
	expect((await estimate()).estimate).toBeNull();
	await save(trip(3, 18));
	expect(await count()).toBe(4);
	await rows("update depot set latitude=52 where id=?", [depot]);
	expect(await history(outbound, colleague)).toBeNull();
	expect(await history(outbound, south.engineer)).toBeNull();
	expect(await as(south.engineer, () => submit(saveOrderTime, trip(3, 18)))).toMatchObject({
		status: 404,
	});
	TRAVEL_HISTORY_TENANTS.length = 0;
	expect(await history()).toBeNull();
	TRAVEL_HISTORY_TENANTS.push(org);
	advance(89);
	expect(await history()).toBe(18);
	advance(90);
	expect(await history()).toBeNull();
});

test("losing the previous stop before saving drops its key but keeps the entered distance", async () => {
	const worker = await engineerIdOf(actor);
	const prior = await value<number>(
		`insert into "order"(organization_id, customer_id, engineer_id, number, status, type, priority, description, completed_at)
		select organization_id, customer_id, ?, 'PREV', 'completed', 'repair', 'normal', 'Repair', ?
		from customer_site where organization_id=? and id<>? limit 1 returning id`,
		[worker, first.toZonedDateTime("Europe/Amsterdam").epochMilliseconds / 1000, org, siteId],
	);
	const previous = await value<number>(
		`insert into order_site(organization_id,order_id,customer_id,site_id)
		select o.organization_id,o.id,o.customer_id,s.id from "order" o join customer_site s on s.customer_id=o.customer_id where o.id=? and s.id<>? limit 1 returning site_id`,
		[prior, siteId],
	);
	await rows(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,work_start,work_end,work_minutes)
		values(?,?,?,'Driver',?,'08:00','09:00',60)`,
		[org, prior, worker, first.toString()],
	);
	const { key } = await estimate({ previousSiteId: previous });
	expect(key).toBeTruthy();
	await rows("delete from order_time where order_id=?", [prior]);
	await save(trip(0, 18, { manualTo: key }));
	expect(await count()).toBe(0);
	expect(await value("select distance_to from order_time where order_id=?", [orderId])).toBe(18);
});

test("same-day variations count only with three independent days and agreement across every reading", async () => {
	await save(trip(0, 17));
	await save(trip(1, 17));
	await save(trip(1, 18));
	expect(await history()).toBeNull();
	await save(trip(2, 18));
	expect(await history()).toBe(17.5);
	await save(trip(2, 31));
	expect(await history()).toBeNull();
});

test.each([
	{ distances: [12, 18, 31], median: null },
	{ distances: [5, 6, 6], median: 6 },
	{ distances: [18, 20, 22], median: 20 },
	{ distances: [17, 20, 22], median: null },
	{ distances: [17, 18, 17, 18], median: 17.5 },
])(
	"the median of $distances requires agreement within 1 km or 10%",
	async ({ distances, median }) => {
		for (const [i, km] of distances.entries()) await save(trip(i, km));
		expect(await history()).toBe(median);
	},
);

test("old clients, accepted guesses, passengers, stale routes and office entries supply no history", async () => {
	TRAVEL_HISTORY_TENANTS.length = 0;
	await save(trip(0, 18));
	TRAVEL_HISTORY_TENANTS.push(org);
	for (let i = 1; i <= 3; i++) {
		const { manualTo: _key, ...fields } = trip(i, 18);
		expect(await as(actor, () => submit(saveOrderTime, fields))).toMatchObject({ status: 200 });
	}
	await save(trip(4, 0));
	await save(trip(5, 18, { manualTo: "stale" }));
	await save(trip(6, 18, { day: first.toString() }));
	await save(trip(7, 18), north.member);
	expect(await count()).toBe(0);
	expect(await history()).toBeNull();
	expect(await value("select count(*) from order_time where order_id=?", [orderId])).toBe(8);
});

test("corrections forget only the changed leg, deletion and reassignment forget both", async () => {
	const both = { travelBackMinutes: 15, distanceBack: 9, manualBack: back };
	for (let i = 0; i < 3; i++) await save(trip(i, 18, both));
	const entries = await rows<{ id: number }>(
		"select id from order_time where order_id=? order by day",
		[orderId],
	);
	expect(await history(back)).toBe(9);
	const entryId = String(entries[2].id);
	await rows("update order_time set distance_to=22 where id=?", [entryId]);
	expect(await history()).toBeNull();
	await save(trip(2, 21, { ...both, entryId }), north.member);
	await save(trip(2, 18, { ...both, entryId }));
	expect(await history()).toBeNull();
	expect(await history(back)).toBe(9);
	await save(
		trip(2, 18, { ...both, entryId, engineerId: String(await engineerIdOf(colleague)) }),
		north.member,
	);
	expect(await count()).toBe(4);
	await save(trip(2, 18, { ...both, entryId: String(entries[1].id) }));
	expect(await count()).toBe(2);
	expect(
		await as(actor, () => submit(deleteOrderTime, { id: String(entries[0].id) })),
	).toMatchObject({ status: 200 });
	expect(await count()).toBe(0);
});
