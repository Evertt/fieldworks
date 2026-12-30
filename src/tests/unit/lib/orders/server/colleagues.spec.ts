/**
 * Colleagues on an order, on the seeded demo database: the office puts an engineer on another's
 * order, which is then in their portal too, where they work on it and register their own time;
 * taken off, it's a 404 again and they're told. South's order and engineers are out of reach.
 */
import { beforeAll, expect, test } from "vite-plus/test";

import { getOrder, saveOrderTime, setOrderColleagues } from "#lib/orders/remotes.ts";
import { addNote, getMyOrder, getMyWork } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";

const erik = north.engineer;
const northId = organizationId("north");

let me: number;
/** Someone else's order under way, and South's. */
let theirs: { id: number; number: string; engineer_id: number };
let southern: { id: number; engineer_id: number };

const setTo = (id: number, engineerIds: number[]) =>
	as(north.member, () =>
		submit(setOrderColleagues, { id: String(id), engineerIds: engineerIds.map(String) }),
	);
const log = () =>
	value<string>(
		`select changes from activity where subject_type = 'order' and subject_id = ?
		 order by id desc limit 1`,
		[String(theirs.id)],
	);

beforeAll(async () => {
	me = await value<number>(
		`select e.id from engineer e join user u on u.id = e.user_id where u.email = ?
		 and e.organization_id = ?`,
		[erik.email, northId],
	);
	[theirs] = await rows(
		`select id, number, engineer_id from "order" where status = 'in_progress'
		 and organization_id = ? and engineer_id <> ? order by id limit 1`,
		[northId, me],
	);
	[southern] = await rows(
		`select id, engineer_id from "order" where status = 'in_progress' and organization_id = ? limit 1`,
		[organizationId("south")],
	);
	expect([me, theirs, southern].every(Boolean)).toBe(true);
	// This fixture can take a first labour entry without replacing entered hours.
	await rows('update "order" set labor_hours = 0 where id = ?', [theirs.id]);
});

test("an engineer put on another's order works on it with them", async () => {
	expect(await as(erik, () => call(getMyOrder, theirs.number))).toMatchObject({ status: 404 });
	expect(await setTo(theirs.id, [me, theirs.engineer_id])).toMatchObject({ status: 200 });
	expect(JSON.parse(await log())).toEqual({ colleagueIds: [[], [me]] });

	await as(erik, async () => {
		const { colleagues } = await data(getMyOrder, theirs.number);
		// Whom they work with: the order's engineer, not themselves.
		expect(colleagues.map((one) => one.id)).toEqual([theirs.engineer_id]);
		const { open } = await data(getMyWork);
		expect(open.map((one) => one.id)).toContain(theirs.id);
		expect(await submit(addNote, { id: String(theirs.id), text: "Two of us" })).toMatchObject({
			status: 200,
		});
		expect(
			await submit(saveOrderTime, {
				orderId: String(theirs.id),
				day: "2026-12-24",
				workStart: "09:00",
				workEnd: "10:00",
			}),
		).toMatchObject({ status: 200 });
	});
	const { colleagues, time } = await as(north.member, () => data(getOrder, theirs.number));
	expect(colleagues).toMatchObject([{ id: me }]);
	expect(time).toMatchObject([{ engineerId: me }]);
});

test("only the tenant's engineers and orders", async () => {
	expect(await setTo(theirs.id, [southern.engineer_id])).toHaveProperty("issues");
	expect(await setTo(southern.id, [me])).toMatchObject({ status: 404 });
	expect(
		await value(`select count(*) from order_colleague where order_id = ?`, [southern.id]),
	).toBe(0);
});

test("taken off it, it's a 404 again", async () => {
	expect(await setTo(theirs.id, [])).toMatchObject({ status: 200 });
	expect(JSON.parse(await log())).toEqual({ colleagueIds: [[me], []] });
	expect(await as(erik, () => call(getMyOrder, theirs.number))).toMatchObject({ status: 404 });
});

test("a stale picker cannot undo an addition and an unassigned order still allows removal", async () => {
	const { order } = await as(north.member, () => data(getOrder, theirs.number));
	await setTo(theirs.id, [me]);
	expect(
		await as(north.member, () =>
			submit(setOrderColleagues, {
				id: String(theirs.id),
				version: String(order.version),
				engineerIds: [],
			}),
		),
	).toHaveProperty("issues");
	await rows('update "order" set engineer_id=null where id=?', [theirs.id]);
	expect(await setTo(theirs.id, [theirs.engineer_id])).toHaveProperty("issues");
	expect(await setTo(theirs.id, [])).toMatchObject({ status: 200 });
	expect(await as(erik, () => call(getMyOrder, theirs.number))).toMatchObject({ status: 404 });
});
