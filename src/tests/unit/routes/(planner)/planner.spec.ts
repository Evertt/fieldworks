import { expect, test } from "vite-plus/test";

import { currentDay } from "#lib/dates.ts";
import { getOrder } from "#lib/orders/remotes.ts";
import {
	getPlannerDay,
	getPlannerMonth,
	orderFromPhone,
	planFromPhone,
} from "#routes/(planner)/planner/planner.remote.ts";
import { as, call, data, north, rows, submit, value } from "#unit/lib/server/harness/index.ts";

const day = "2033-06-07";
async function fields() {
	const id = await value<number>("select min(id) from customer where organization_id='org-north'");
	return {
		id: String(id),
		description: "Phone visit",
		type: "repair",
		priority: "normal",
		engineerId: "",
		day,
		time: "09:00",
	};
}
test("a phone order respects office access, active engineers, tenant and hidden type settings", async () => {
	const input = await fields();
	const create = (changes: Record<string, string>) =>
		as(north.member, () => submit(orderFromPhone, { ...input, ...changes }));
	expect((await as(north.engineer, () => submit(orderFromPhone, input))).status).toBe(403);
	const foreign = await value<number>(
		"select min(id) from customer where organization_id='org-south'",
	);
	expect(await create({ id: String(foreign) })).toHaveProperty("issues");
	const [worker] = await rows<{ id: number }>(
		"update engineer set active=0 where id=(select min(id) from engineer where organization_id='org-north') returning id",
	);
	expect(await create({ engineerId: String(worker.id) })).toHaveProperty("issues");
	await rows(
		"insert into order_type_setting(organization_id,type,names,hidden) values('org-north','damage','{}',1) on conflict(organization_id,type) do update set hidden=1",
	);
	expect(await create({ type: "damage" })).toHaveProperty("issues");
	expect(await create({})).toMatchObject({ status: 200 });
});
test("phone planning checks the opened version and still accepts an installed app without it", async () => {
	const input = await fields();
	await as(north.member, () => submit(orderFromPhone, input));
	const [{ number }] = await as(north.member, () => data(getPlannerDay, day));
	const read = () => as(north.member, () => data(getOrder, number));
	const { order } = await read();
	const plan = { number, day, time: "11:00", engineerId: "" };
	expect(await as(north.member, () => submit(planFromPhone, plan))).toMatchObject({ status: 200 });
	const stale = await as(north.member, () =>
		submit(planFromPhone, { ...plan, version: String(order.version), time: "12:00" }),
	);
	expect(stale).toHaveProperty("issues");
	expect((await read()).order.scheduledFor?.epochMilliseconds).toBe(
		order.scheduledFor!.epochMilliseconds + 7200000,
	);
});
test("the day shows every appointment beyond the inbox limit, only in the office", async () => {
	const input = await fields();
	await rows(
		`with recursive seq(n) as (select 1 union all select n+1 from seq where n<51)
 insert into "order"(organization_id,customer_id,number,description,type,priority,status,scheduled_for)
 select 'org-north',?,'TEST-'||n,'day test','repair','normal','scheduled',? from seq`,
		[Number(input.id), Temporal.Instant.from(day + "T12:00:00Z").epochMilliseconds / 1000],
	);
	expect(
		(await as(north.member, () => data(getPlannerDay, day))).filter((job) =>
			job.number.startsWith("TEST-"),
		),
	).toHaveLength(51);
	expect((await as(north.customer, () => call(getPlannerDay, day))).status).toBe(403);
});

test("a month counts what's planned on each day, as the day itself lists", async () => {
	const { on, count } = await as(north.member, async () => {
		const month = await data(getPlannerMonth, currentDay().toString());
		expect(month.length).toBeGreaterThan(0);
		return month[0];
	});
	expect(await as(north.member, () => data(getPlannerDay, on))).toHaveLength(count);
	expect((await as(north.engineer, () => call(getPlannerMonth, on))).status).toBe(403);
});
