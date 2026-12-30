/**
 * The parts on an order that aren't in the catalogue, on the seeded database: the engineer adds them
 * on a job under way without a price, which they never see; the office prices them; and nobody
 * reaches another's. That the order isn't invoiced before that is invoicing's (`open-costs.spec.ts`).
 */
import { beforeAll, expect, test } from "vite-plus/test";

import { getOrder } from "#lib/orders/order.remote.ts";
import { getFieldMaterials } from "#modules/materials/engineer/field-materials.remote.ts";
import {
	deleteFieldPart,
	deleteOfficePart,
	getLooseParts,
	saveFieldPart,
	saveOfficePart,
} from "#modules/materials/loose/loose-parts.remote.ts";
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

const northId = organizationId("north");

interface Order {
	id: number;
	number: string;
}
/** The engineer's order under way, and a colleague's. */
let job: Order;
let colleagues: Order;

const orderWhere = async (where: string, args: (string | number)[]) =>
	(await rows<Order>(`select id, number from "order" where ${where} order by id limit 1`, args))[0];

const setStatus = (id: number, status: string) =>
	rows(`update "order" set status = ?, completed_at = ? where id = ?`, [
		status,
		status === "completed" ? 1790000000 : null,
		id,
	]);

const part = (order: Order, changes: Record<string, unknown> = {}) => ({
	orderId: String(order.id),
	id: "",
	version: "0",
	name: "Hinge bolt M12",
	quantity: 2,
	unit: "pcs",
	...changes,
});
const partsOn = (order: Order) =>
	as(north.member, () => data(getLooseParts, order.number)).then(({ parts }) => parts);

beforeAll(async () => {
	const erik = (await value<number>(
		`select e.id from engineer e join user u on u.id = e.user_id
		 where u.email = ? and e.organization_id = ?`,
		[north.engineer.email, northId],
	))!;
	job = await orderWhere(`organization_id = ? and engineer_id = ? and status = 'scheduled'`, [
		northId,
		erik,
	]);
	colleagues = await orderWhere(
		`organization_id = ? and engineer_id <> ? and status = 'scheduled'
		 and not exists (select 1 from order_colleague c where c.order_id = "order".id)`,
		[northId, erik],
	);
	await setStatus(job.id, "in_progress");
	await setStatus(colleagues.id, "in_progress");
});

test("an engineer adds a part, and neither sets nor sees its price", async () => {
	const added = await as(north.engineer, () => submit(saveFieldPart, part(job, { unitPrice: 99 })));
	expect(added).toMatchObject({ status: 200 });
	const [stored] = await partsOn(job);
	expect(stored).toMatchObject({ name: "Hinge bolt M12", quantity: 2, unitPrice: null });

	// The office prices it, and it counts in the order's price.
	const before = (await as(north.member, () => data(getOrder, job.number))).totals;
	expect(before.costs.some((cost) => cost.open?.includes("Hinge bolt M12"))).toBe(true);
	const priced = part(job, {
		id: String(stored.id),
		version: String(stored.version),
		unitPrice: 12.5,
	});
	expect(await as(north.member, () => submit(saveOfficePart, priced))).toMatchObject({
		status: 200,
	});
	const after = (await as(north.member, () => data(getOrder, job.number))).totals;
	const sum = (costs: { amount: number }[]) =>
		costs.reduce((total, cost) => total + cost.amount, 0);
	expect(sum(after.costs) - sum(before.costs)).toBe(2500);
	expect(after.costs.some((cost) => cost.open)).toBe(false);

	const seen = await as(north.engineer, () => data(getFieldMaterials, job.number));
	expect(seen.loose).toMatchObject([{ name: "Hinge bolt M12", quantity: 2 }]);
	expect(JSON.stringify(seen.loose)).not.toMatch(/price/i);
});

test("the engineer's change keeps the office's price, unless it's another part by then", async () => {
	const change = async (changes: Record<string, unknown>) => {
		const [{ id, version }] = await partsOn(job);
		const saved = await as(north.engineer, () =>
			submit(saveFieldPart, part(job, { id: String(id), version: String(version), ...changes })),
		);
		expect(saved).toMatchObject({ status: 200 });
		return (await partsOn(job))[0].unitPrice;
	};
	expect(await change({ quantity: 3 })).toBe(1250);
	expect(await change({ quantity: 3, name: "Hinge bolt M16" })).toBeNull();
});

test("the engineer's part doesn't outdate the office's open order form", async () => {
	const versionOf = async () =>
		(await as(north.member, () => data(getOrder, job.number))).order.version;
	const opened = await versionOf();
	const [{ id, version }] = await partsOn(job);
	await as(north.engineer, () =>
		submit(
			saveFieldPart,
			part(job, { id: String(id), version: String(version), name: "Hinge bolt M16", quantity: 4 }),
		),
	);
	expect((await partsOn(job))[0].quantity).toBe(4);
	expect(await versionOf()).toBe(opened);
});

test("refuses part of a piece, and a change from an outdated dialog", async () => {
	const half = await as(north.engineer, () => submit(saveFieldPart, part(job, { quantity: 0.5 })));
	expect(half.issues).toHaveLength(1);
	const [{ id }] = await partsOn(job);
	const outdated = await as(north.member, () =>
		submit(saveOfficePart, part(job, { id: String(id), version: "1", unitPrice: 1 })),
	);
	expect(outdated.issues).toHaveLength(1);
	expect((await partsOn(job))[0].unitPrice).toBeNull();
});

test("once the job is done only the office changes them", async () => {
	await setStatus(job.id, "completed");
	const [{ id, version }] = await partsOn(job);
	const late = await as(north.engineer, () =>
		submit(deleteFieldPart, { id: String(id), version: String(version) }),
	);
	expect(late.status).not.toBe(200);
	const priced = part(job, { id: String(id), version: String(version), unitPrice: 4 });
	expect(await as(north.member, () => submit(saveOfficePart, priced))).toMatchObject({
		status: 200,
	});
	expect((await partsOn(job))[0].unitPrice).toBe(400);
	await setStatus(job.id, "in_progress");
});

test("nobody reaches the parts of an order that isn't theirs", async () => {
	const [{ id, version }] = await partsOn(job);
	const removal = { id: String(id), version: String(version) };
	expect(await as(south.owner, () => submit(deleteOfficePart, removal))).toMatchObject({
		status: 404,
	});
	expect(await as(south.owner, () => submit(saveOfficePart, part(job)))).toMatchObject({
		status: 404,
	});
	expect(await as(south.owner, () => call(getLooseParts, job.number))).toMatchObject({
		status: 404,
	});
	// A colleague's order, and a part of another order by its id.
	expect(await as(north.engineer, () => submit(saveFieldPart, part(colleagues)))).toMatchObject({
		status: 404,
	});
	const moved = part(colleagues, { id: String(id), version: String(version), unitPrice: 1 });
	expect(await as(north.member, () => submit(saveOfficePart, moved))).toMatchObject({
		status: 404,
	});
	expect(await partsOn(job)).toHaveLength(1);

	const removed = await as(north.engineer, () => submit(deleteFieldPart, removal));
	expect(removed).toMatchObject({ status: 200 });
	expect(await partsOn(job)).toEqual([]);
});
