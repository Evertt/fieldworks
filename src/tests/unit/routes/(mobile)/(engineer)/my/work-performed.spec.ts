import { beforeAll, expect, test } from "vite-plus/test";

import { getCurrentUser } from "#lib/auth/session.remote.ts";
import { getOrder } from "#lib/orders/remotes.ts";
import { getPortalOrder } from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import {
	completeWork,
	getMyOrder,
	saveWorkPerformed,
} from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import {
	as,
	call,
	data,
	north,
	rows,
	south,
	submit,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";

const lead = north.engineer;
const colleague = { ...lead, email: "second.shift@north.harness.example" };
const number = "WORK-17";
let id: string, customerId: string;
const read = (actor = lead) => as(actor, () => data(getMyOrder, number));
const save = (
	text: string,
	revision: number,
	actor = lead,
	override: Record<string, string> = {},
) =>
	as(actor, async () => {
		const { noteOwner } = await data(getCurrentUser);
		return submit(saveWorkPerformed, {
			id,
			customerId,
			owner: noteOwner!,
			text,
			revision: String(revision),
			...override,
		});
	});
const finish = (reviewedWork?: string) =>
	as(lead, () =>
		submit(completeWork, {
			id,
			customerId,
			engineerSignature: drawn,
			signature: drawn,
			signerName: "On site",
			...(reviewedWork === undefined ? {} : { reviewedWork }),
		}),
	);

beforeAll(async () => {
	await as(colleague, () => data(getCurrentUser));
	customerId = String(
		await value(
			"select customer_id from portal_contact where email=? and organization_id='org-north'",
			[north.customer.email],
		),
	);
	id = String(
		await value(
			`insert into "order"(organization_id,customer_id,number,description,type,priority,status,engineer_id,scheduled_for,scheduled_until)
	select 'org-north',?,?,'Fix gate','repair','normal','in_progress',e.id,1790000000,1790086400
	from engineer e join user u on e.user_id=u.id where e.organization_id='org-north' and u.email=? returning id`,
			[customerId, number, lead.email],
		),
	);
});

test("only the assigned crew can edit for this customer and signed-in account", async () => {
	expect(await save("Mine", 0, south.engineer)).toMatchObject({ status: 404 });
	expect(await save("Mine", 0, colleague)).toMatchObject({ status: 404 });
	expect(await as(colleague, () => call(getMyOrder, number))).toMatchObject({ status: 404 });
	expect(await save("Mine", 0, lead, { owner: "another user" })).toMatchObject({ status: 400 });
	expect(await save("Mine", 0, lead, { customerId: String(Number(customerId) + 1) })).toMatchObject(
		{ status: 400 },
	);
	expect(await save("x".repeat(1001), 0)).toMatchObject({ status: 400 });
	expect(await read()).toMatchObject({ workPerformed: null, workRevision: 0 });
});

test(
	"one report across shifts, no lost edit, stale completion or second effect on retry",
	{ tags: "fast" },
	async () => {
		const second = await value<number>(
			`select e.id from engineer e join user u on e.user_id=u.id where e.organization_id='org-north' and u.email=?`,
			[colleague.email],
		);
		await rows(
			"insert into order_colleague(organization_id,order_id,engineer_id) values('org-north',?,?)",
			[id, second],
		);
		await rows(
			"insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) values('org-north',?,?,1,1)",
			[id, second],
		);
		const first = (await withoutModule("north", "checklists", () => save("x".repeat(1000), 0)))
			.data!;
		expect(first).toBeGreaterThan(0);
		expect(await read(colleague)).toMatchObject({
			workRevision: first,
			workPerformed: "x".repeat(1000),
		});
		const edited = (await save("  Checked gate.\r\nAdjusted latch. ", first, colleague)).data!;
		expect(edited).toBeGreaterThan(first);
		const report = "Checked gate.\nAdjusted latch.";
		expect(await save(report, first, colleague)).toMatchObject({ status: 200, data: edited });
		expect(await save("My older edit", first)).toMatchObject({ status: 400 });
		expect(await finish(String(first))).toMatchObject({ status: 400 });
		expect(await finish()).toMatchObject({ status: 400 });
		expect(await rows("select * from order_signoff where order_id=?", [id])).toEqual([]);
		expect(await as(north.member, () => data(getOrder, number))).toMatchObject({
			workPerformed: report,
		});
		expect((await as(north.customer, () => data(getPortalOrder, number))).workPerformed).toBeNull();
		expect(await read()).toMatchObject({
			workPerformed: report,
			workRevision: edited,
			order: { status: "in_progress", description: "Fix gate" },
		});
		expect(
			await rows(
				"select id,action,changes,note from activity where subject_type='order' and subject_id=? order by id",
				[id],
			),
		).toEqual([
			{ id: first, action: "work_reported", changes: null, note: null },
			{ id: edited, action: "work_reported", changes: null, note: null },
		]);
		const cleared = (await save(" ", edited)).data!;
		expect(cleared).toBeGreaterThan(edited);
		expect(await read()).toMatchObject({ workPerformed: null, workRevision: cleared });
		expect(await save("New", 0)).toMatchObject({ status: 400 });
		const restored = (await save(report, cleared)).data!;
		expect(restored).toBeGreaterThan(cleared);
		expect(await finish(String(edited))).toMatchObject({ status: 400 });
		expect(await finish(String(restored))).toMatchObject({ status: 200 });
		expect(await save("Late", restored, colleague)).toMatchObject({ status: 400 });
		expect((await as(north.customer, () => data(getPortalOrder, number))).workPerformed).toBe(
			report,
		);
		expect(await rows("select text from order_work where order_id=?", [id])).toEqual([
			{ text: report },
		]);
	},
);
