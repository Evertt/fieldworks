import { expect, test } from "vite-plus/test";

import { deleteOrderTime, getOrder, saveOrderTime } from "#lib/orders/remotes.ts";
import { serveWorkOrder } from "#lib/orders/server/index.ts";
import { labourBasis } from "#lib/orders/time/time.ts";
import {
	checkAssistedTime,
	completeWork,
	getMyOrder,
	saveAssistedTime,
} from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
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
import { pdfTexts } from "#unit/pdf.test-support.ts";
import { drawn } from "#unit/signature.test-support.ts";

import { travelProposal } from "./travel.test-support.ts";

const erik = north.engineer;

test("concurrent saves, reconciliation and replay record travel only once, even after removal", async () => {
	const { id, number, input, check, send } = await travelProposal("TRAVEL-RECEIPT");
	const saved = () => as(erik, () => data(checkAssistedTime, check));
	expect(await saved()).toBe(false);
	const answers = await Promise.all([send(), send()]);
	expect(answers.map((a) => a.status)).toEqual([200, 200]);
	expect(await saved()).toBe(true);
	expect((await send()).status).toBe(200);
	await as(erik, async () => {
		const { time, order } = await data(getMyOrder, number);
		expect(order.laborHours).toBe(0);
		expect(time).toMatchObject([{ travelToMinutes: 20, distanceTo: 14 }]);
		expect(
			await value(
				"select count(*) from activity where subject_type='order_time' and action='created' and parent_id=?",
				[String(id)],
			),
		).toBe(1);
		expect(await submit(saveAssistedTime, { ...input, distanceTo: 15 })).toHaveProperty("issues");
		// Phone B reviewed the identical labour total before this travel-only insert.
		expect(
			await submit(saveAssistedTime, { ...input, clientKey: crypto.randomUUID() }),
		).toMatchObject({ issues: [{ path: ["timeReview"] }] });
		expect((await submit(deleteOrderTime, { id: String(time[0].id) })).status).toBe(200);
	});
	expect((await send()).status).toBe(200);
	expect((await as(erik, () => data(getMyOrder, number))).time).toEqual([]);
});

test("assisted saves require today's assigned worker, their own visit and the reviewed labour", async () => {
	const { id, number, input, check, send } = await travelProposal("TRAVEL-REVIEW");
	const other = await travelProposal("TRAVEL-OTHER");
	for (const actor of [south.engineer, north.customer]) {
		await as(actor, async () => {
			const status = actor === south.engineer ? 404 : 403;
			expect((await submit(saveAssistedTime, input)).status).toBe(status);
			expect((await call(checkAssistedTime, check)).status).toBe(status);
		});
	}
	const worker = await value<number>('select engineer_id from "order" where id=?', [id]);
	await as(erik, async () => {
		for (const invalid of [
			{ orderId: other.input.orderId },
			{ engineerId: String(worker) },
			{ entryId: "1" },
			{ day: "2020-03-01" },
			{ laborBasis: undefined },
			{ distanceTo: undefined },
			{ travelBackMinutes: undefined },
			{ correctionMinutes: 12 },
		]) {
			expect(await submit(saveAssistedTime, { ...input, ...invalid })).toHaveProperty("issues");
		}
		await rows('update "order" set labor_hours=41.5 where id=?', [id]);
		expect(await submit(saveAssistedTime, input)).toHaveProperty("issues");
		expect(await data(checkAssistedTime, check)).toBe(false);
		const updated = {
			...input,
			laborBasis: labourBasis(41.5, []).key,
			workStart: "08:20",
			workEnd: "09:50",
			clientKey: crypto.randomUUID(),
		};
		expect((await submit(saveAssistedTime, updated)).status).toBe(200);
		expect((await submit(saveAssistedTime, updated)).status).toBe(200);
		expect((await data(getMyOrder, number)).order.laborHours).toBe(1.5);
	});
	await rows('update "order" set engineer_id=null where id=?', [id]);
	expect((await send()).status).toBe(404);
	expect((await as(erik, () => call(checkAssistedTime, check))).status).toBe(404);
});

test("a worker moved to another day can still see the order but cannot save a stale proposal", async () => {
	const { id, number, send } = await travelProposal("TRAVEL-SHIFT");
	const org = organizationId("north");
	await rows(
		'update "order" set scheduled_for=unixepoch(), scheduled_until=unixepoch()+3*86400 where id=?',
		[id],
	);
	await rows(
		'insert into order_worker_days(organization_id,order_id,engineer_id,from_day,until_day) select ?,id,engineer_id,2,2 from "order" where id=?',
		[org, id],
	);
	expect((await as(erik, () => data(getMyOrder, number))).visit.timeReview).toBeUndefined();
	expect(await send()).toHaveProperty("issues");
});

test("completion on another phone seals a proposal, while deliberate legacy edits still work", async () => {
	const { id, number, input, send } = await travelProposal("TRAVEL-SIGNED");
	expect(
		await as(erik, () =>
			submit(completeWork, {
				id: String(id),
				signerName: "Robin Customer",
				signature: drawn,
				engineerSignature: drawn,
			}),
		),
	).toMatchObject({ status: 200 });
	const snapshot = () =>
		as(north.member, async () => {
			const { order, time, totals, signoff } = await data(getOrder, number);
			const pdf = await serveWorkOrder(String(id));
			return {
				laborHours: order.laborHours,
				time,
				totals,
				signoff,
				lines: pdfTexts(new Uint8Array(await pdf.arrayBuffer())),
			};
		});
	const signed = await snapshot();
	expect(signed.signoff).toMatchObject({ signerName: "Robin Customer" });
	expect(await send()).toHaveProperty("issues");
	expect(await snapshot()).toEqual(signed);
	expect(
		(
			await as(erik, () =>
				submit(saveOrderTime, {
					orderId: String(id),
					day: input.day,
					workStart: "08:20",
					workEnd: "09:50",
				}),
			)
		).status,
	).toBe(200);
	expect((await snapshot()).laborHours).toBe(1.5);
});
