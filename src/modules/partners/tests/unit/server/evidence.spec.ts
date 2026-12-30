/**
 * What a partner gets of a finished job is taken once, when it's done, so it must be of the finished
 * order: after every module saved its part of it. Here with the modules the other way round than the
 * registry has them, so partners is asked before materials.
 */
import { expect, test, vi } from "vite-plus/test";

import { updateOrder } from "#lib/orders/order.remote.ts";
import { getShares } from "#modules/partners/partners.remote.ts";
import { editForm, orderId, snapshot } from "#unit/lib/orders/server/order-form.test-support.ts";
import {
	as,
	data,
	north,
	rows,
	shltr,
	submit,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";

vi.mock(import("#lib/server/modules/hooks.gen.ts"), async (importOriginal) => {
	const real = await importOriginal();
	return {
		generatedServerModules: () => real.generatedServerModules().toReversed() as never,
	};
});

test("parts added in the save that completes the job reach the partner", async () => {
	const [job] = await rows<{ number: string; copy: string }>(
		`select o.number, s.number copy from partner_share s join "order" o on o.id = s.order_id
		 where s.incoming = 0 and s.key = 'demo-in_progress'`,
	);
	const [material] = await rows<{ id: number; name: string }>(
		"select id, name from material where organization_id = 'org-shltr' and stock > 10 limit 1",
	);
	const input = await editForm(shltr.member, job.copy, {
		status: "completed",
		modules: { materials: { lines: [{ materialId: String(material.id), quantity: 2 }] } },
	});
	// Without their checklists, which would have to be filled in first.
	await withoutModule("shltr", "checklists", async () => {
		const parts = input.parts.filter((part) => !part.includes("checklists"));
		expect(await as(shltr.member, () => submit(updateOrder, { ...input, parts }))).toMatchObject({
			status: 303,
		});
	});

	const [share] = (await as(north.member, () => data(getShares, job.number))).shares;
	expect(share.status).toBe("completed");
	expect(share.result?.parts).toMatchObject([{ name: material.name, quantity: 2 }]);
});

test("what partners refuses, after the others saved, leaves nothing of theirs behind", async () => {
	const [job] = await rows<{ number: string }>(
		`select o.number from partner_share s join "order" o on o.id = s.order_id
		 where s.incoming = 0 and s.key = 'demo-scheduled'`,
	);
	const id = await orderId(job.number, "org-north");
	const [material] = await rows<{ id: number }>(
		"select id from material where organization_id = 'org-north' and stock > 10 limit 1",
	);
	const [other] = await rows<{ id: number }>(
		`select id from customer where organization_id = 'org-north'
		 and id != (select customer_id from "order" where id = ?) limit 1`,
		[id],
	);
	const movements = () => rows("select * from stock_movement where order_id = ?", [id]);
	const before = [await snapshot(id), await movements()];
	const input = await editForm(north.member, job.number, {
		customerId: String(other.id),
		equipmentIds: [],
		siteId: "",
		modules: { materials: { lines: [{ materialId: String(material.id), quantity: 3 }] } },
	});
	const answer = await as(north.member, () => submit(updateOrder, input));
	expect(answer).toMatchObject({ status: 400 });
	expect(JSON.stringify(answer)).toContain("Keep the same customer on a shared order");
	expect([await snapshot(id), await movements()]).toEqual(before);
});
