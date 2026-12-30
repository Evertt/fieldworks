/**
 * Time registered on orders, on the seeded demo database: the engineer registers theirs on their
 * job and changes only their own, the office any and corrects it, the order's hours are what the
 * entries add up to, the customer doesn't see it, and South's order and entries are 404s.
 */
import { beforeAll, describe, expect, test } from "vite-plus/test";

import { deleteOrderTime, getOrder, saveOrderTime } from "#lib/orders/remotes.ts";
import { labourBasis } from "#lib/orders/time/time.ts";
import { getMyOrder, logHours } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	rows,
	south,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";

const erik = north.engineer;

interface Order {
	id: number;
	number: string;
	engineer_id: number;
}

let own: Order;
let southern: Order;

const input = (order: Order, more: Record<string, unknown> = {}) => ({
	orderId: String(order.id),
	day: "2026-12-24",
	workStart: "08:00",
	workEnd: "10:30",
	breakMinutes: 15,
	travelToMinutes: 20,
	distanceTo: 12,
	...more,
});
const hours = (order: Order) =>
	value<number>(`select labor_hours from "order" where id = ?`, [order.id]);
const entries = (order: Order) =>
	rows<{ id: number; work_minutes: number; correction_minutes: number; worker_name: string }>(
		`select * from order_time where order_id = ? order by id`,
		[order.id],
	);

beforeAll(async () => {
	const mine = await value<number>(
		`select e.id from engineer e join user u on u.id = e.user_id where u.email = ?
		 and e.organization_id = ?`,
		[erik.email, organizationId("north")],
	);
	const underWay = async (where: string, arg: number | string) => {
		const [found] = await rows<Order>(
			`select id, number, engineer_id from "order" where status = 'in_progress' and ${where}
			 order by id limit 1`,
			[arg],
		);
		return found;
	};
	own = await underWay("engineer_id = ?", mine);
	southern = await underWay("organization_id = ?", organizationId("south"));
	expect([own, southern].every(Boolean)).toBe(true);
});

test("travel preserves entered labour, only an up-to-date preview can replace it", async () => {
	const trip = input(own, { workStart: "", workEnd: "", breakMinutes: 0, travelBackMinutes: 20 });
	await rows('update "order" set labor_hours = 41.5 where id = ?', [own.id]);
	await as(erik, async () => {
		const stale = await submit(saveOrderTime, { ...trip, laborBasis: labourBasis(0, []).key });
		expect(stale).toHaveProperty("issues");
		expect(await entries(own)).toHaveLength(0);
		const basis = labourBasis(41.5, []).key;
		expect(await submit(saveOrderTime, { ...trip, laborBasis: basis })).toMatchObject({
			status: 200,
		});
		const [travel] = await entries(own);
		expect(await hours(own)).toBe(41.5);
		expect(await submit(saveOrderTime, input(own))).toHaveProperty("issues");
		expect(await entries(own)).toEqual([travel]);
		expect(await hours(own)).toBe(41.5);
		expect(
			await submit(deleteOrderTime, { id: String(travel.id), laborBasis: basis }),
		).toMatchObject({ status: 200 });
		expect(await hours(own)).toBe(41.5);
		expect(await submit(saveOrderTime, input(own, { laborBasis: basis }))).toMatchObject({
			status: 200,
		});
		expect(await hours(own)).toBe(2.25);
		const [work] = await entries(own);
		expect(await submit(deleteOrderTime, { id: String(work.id) })).toMatchObject({ status: 200 });
		expect(await hours(own)).toBe(0);
	});
});

describe("an engineer", () => {
	test("logs time that updates the order's hours", { tags: "fast" }, async () => {
		const laborBasis = labourBasis(await hours(own), []).key;
		const answer = await as(erik, () =>
			submit(
				saveOrderTime,
				input(own, { laborBasis, extraMinutes: 30, extraDescription: "New seal" }),
			),
		);
		expect(answer).toMatchObject({ status: 200 });
		const { time, visit } = await as(erik, () => data(getMyOrder, own.number));
		expect(time).toMatchObject([{ workMinutes: 135, extraMinutes: 30, changeable: true }]);
		expect(visit).toHaveProperty("startedAt");
		expect(await hours(own)).toBe(2.75);
		expect(
			await value(
				`select action from activity where subject_type = 'order_time' and parent_id = ? order by id desc limit 1`,
				[String(own.id)],
			),
		).toBe("created");
	});

	test("can't set the hours beside it, nor correct it", async () => {
		await as(erik, async () => {
			expect(await submit(logHours, { id: String(own.id), laborHours: 9 })).toHaveProperty(
				"issues",
			);
			const [{ id }] = await entries(own);
			await submit(
				saveOrderTime,
				input(own, {
					entryId: String(id),
					extraMinutes: 30,
					extraDescription: "New seal",
					correctionMinutes: 60,
				}),
			);
		});
		expect(await hours(own)).toBe(2.75);
		expect((await entries(own))[0].correction_minutes).toBe(0);
	});

	test("is told what's wrong with the times", async () => {
		await as(erik, async () => {
			for (const wrong of [
				{ workEnd: "" },
				{ workStart: "" },
				{ breakMinutes: 600 },
				{ workEnd: "07:00" },
				{ extraMinutes: 10 },
				{ workStart: "", workEnd: "", breakMinutes: 0, travelToMinutes: 0 },
			]) {
				expect(await submit(saveOrderTime, input(own, wrong))).toHaveProperty("issues");
			}
		});
		expect(await entries(own)).toHaveLength(1);
	});
});

describe("the office", () => {
	test("corrects an entry, and registers someone else's time, which the engineer can't change", async () => {
		const [{ id }] = await entries(own);
		const other = await value<number>(
			`select id from engineer where organization_id = ? and id <> ? and active = 1 limit 1`,
			[organizationId("north"), own.engineer_id],
		);
		await as(north.member, async () => {
			expect(
				await submit(
					saveOrderTime,
					input(own, { entryId: String(id), engineerId: "", correctionMinutes: -15 }),
				),
			).toMatchObject({ status: 200 });
			expect(await submit(saveOrderTime, input(own, { engineerId: String(other) }))).toMatchObject({
				status: 200,
			});
			const { time } = await data(getOrder, own.number);
			expect(time.map((entry) => entry.changeable)).toEqual([true, true]);
		});
		expect(await hours(own)).toBe(4.25);
		const theirs = (await entries(own))[1].id;
		await as(erik, async () => {
			const { time } = await data(getMyOrder, own.number);
			expect(time.map((entry) => entry.changeable)).toEqual([true, false]);
			expect(await submit(deleteOrderTime, { id: String(theirs) })).toMatchObject({ status: 404 });
		});
		await as(north.member, () => submit(deleteOrderTime, { id: String(theirs) }));
		expect(await hours(own)).toBe(2);
	});
});

test("South's order and entries are 404s, and so are North's to South", async () => {
	const [{ id }] = await entries(own);
	const engineerOfSouth = String(southern.engineer_id);
	for (const actor of [erik, north.member]) {
		await as(actor, async () => {
			expect(await submit(saveOrderTime, input(southern))).toMatchObject({ status: 404 });
		});
	}
	await as(north.member, async () => {
		expect(await submit(saveOrderTime, input(own, { engineerId: engineerOfSouth }))).toHaveProperty(
			"issues",
		);
	});
	await as(south.member, async () => {
		expect(await submit(deleteOrderTime, { id: String(id) })).toMatchObject({ status: 404 });
		expect(await submit(saveOrderTime, input(southern, { entryId: String(id) }))).toMatchObject({
			status: 404,
		});
		expect(await call(getOrder, own.number)).toMatchObject({ status: 404 });
	});
	expect(await entries(own)).toHaveLength(1);
	expect(await entries(southern)).toHaveLength(0);
});

test("a stale visit form cannot erase an office correction or restore old hours", async () => {
	const { time, order } = await as(north.member, () => data(getOrder, own.number));
	const [{ id, version }] = time;
	const form = input(own, { entryId: String(id), version: String(version) });
	expect(
		await as(north.member, () => submit(saveOrderTime, { ...form, correctionMinutes: 15 })),
	).toMatchObject({ status: 200 });
	expect(await as(erik, () => submit(saveOrderTime, form))).toHaveProperty("issues");
	expect(
		await as(erik, () => submit(deleteOrderTime, { id: String(id), version: String(version) })),
	).toHaveProperty("issues");
	expect((await as(north.member, () => data(getOrder, own.number))).order.version).toBeGreaterThan(
		order.version,
	);
	expect(await hours(own)).toBe(2.5);
});
