/**
 * Saving the order form, on the seeded database: a customer change takes the units and the site
 * along, a refusal by a module leaves nothing of the save behind (nor of its photos), a form sent
 * again gives the order it made, agreed prices stay, and an older Undo doesn't overwrite a save.
 */
import { readdirSync } from "node:fs";

import { afterAll, beforeAll, expect, test, vi } from "vite-plus/test";

import { setOrderStatus } from "#lib/orders/order-status.remote.ts";
import { createOrder, getOrderFormOptions, updateOrder } from "#lib/orders/order.remote.ts";
import { undo } from "#routes/office/undo.remote.ts";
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

import { editForm, orderId, snapshot } from "./order-form.test-support.ts";

const settings = await vi.hoisted(async () => {
	const [fs, os, path] = await Promise.all([
		import("node:fs"),
		import("node:os"),
		import("node:path"),
	]);
	return { photosFolder: fs.mkdtempSync(path.join(os.tmpdir(), "save-order-")) };
});
vi.mock("#lib/server/files/settings.ts", () => ({ fileSettings: settings }));

afterAll(async () => {
	const { rmSync } = await import("node:fs");
	rmSync(settings.photosFolder, { recursive: true, force: true });
});

const northId = organizationId("north");

interface Unit {
	id: number;
	customer_id: number;
	site_id: number;
}
/** Two units of one customer, and one of another. */
let own: Unit[], other: Unit;
/** A material with some stock. */
let material: { id: number; stock: number; unit_price: number };

beforeAll(async () => {
	const units = await rows<Unit>(
		"select id, customer_id, site_id from equipment where organization_id = ? order by id",
		[northId],
	);
	own = [...Map.groupBy(units, (unit) => unit.customer_id).values()]
		.find((each) => each.length > 1)!
		.slice(0, 2);
	other = units.find((unit) => unit.customer_id !== own[0].customer_id)!;
	[material] = await rows<typeof material>(
		"select id, stock, unit_price from material where organization_id = ? and stock >= 5 order by id limit 1",
		[northId],
	);
});

const jpeg = () =>
	new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], "door.jpg", { type: "image/jpeg" });
/** The files in the photo store. */
const files = () =>
	readdirSync(settings.photosFolder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => entry.name)
		.sort();

const using = (quantity: number) => ({
	materials: { lines: [{ materialId: String(material.id), quantity }] },
});
const newOrder = (changes: Record<string, unknown> = {}) => ({
	customerId: String(own[0].customer_id),
	equipmentIds: own.map((unit) => String(unit.id)),
	siteId: String(own[0].site_id),
	engineerId: "",
	type: "repair",
	status: "quote",
	priority: "normal",
	description: "Replace the springs",
	scheduledFor: "",
	scheduledTime: "",
	laborHours: 1,
	modules: { materials: { lines: [] } },
	...changes,
});
const create = (input: Record<string, unknown>) =>
	as(north.member, () => submit(createOrder, input));
const save = (input: Record<string, unknown>) => as(north.member, () => submit(updateOrder, input));

/** Makes an order with the form; answers its number and id. */
async function made(changes: Record<string, unknown> = {}) {
	const answer = await create(newOrder(changes));
	expect(answer).toMatchObject({ status: 303 });
	const number = answer.location!.split("/").at(-1)!;
	return { number, id: await orderId(number, northId) };
}

const siteOf = (id: number) => value("select site_id from order_site where order_id = ?", [id]);
const stockOf = () => value<number>("select stock from material where id = ?", [material.id]);
/** The log's entries about an order and what's on it, oldest first. */
const logOf = (id: number) =>
	rows<{ action: string; subject_type: string; changes: string | null }>(
		`select action, subject_type, changes from activity where organization_id = ?
		 and ((subject_type = 'order' and subject_id = ?) or (parent_type = 'order' and parent_id = ?))
		 order by id`,
		[northId, String(id), String(id)],
	);
/** What a refused save may not change: the order, its site, its log and the stock. */
const stored = async (id: number) => [
	await snapshot(id),
	await siteOf(id),
	await logOf(id),
	await stockOf(),
];

test("another customer's order gets their units and site, in one log entry", async () => {
	const { number, id } = await made();
	const before = await logOf(id);
	const form = await editForm(north.member, number, {
		customerId: String(other.customer_id),
		equipmentIds: [String(other.id)],
		siteId: String(other.site_id),
	});
	expect(await save(form)).toMatchObject({ status: 303, location: `/orders/${number}` });

	expect(await value('select customer_id from "order" where id = ?', [id])).toBe(other.customer_id);
	expect(
		await rows("select equipment_id, customer_id, position from order_unit where order_id = ?", [
			id,
		]),
	).toEqual([{ equipment_id: other.id, customer_id: other.customer_id, position: 0 }]);
	expect(await siteOf(id)).toBe(other.site_id);
	const added = (await logOf(id)).slice(before.length);
	expect(added.filter((entry) => entry.subject_type === "order")).toMatchObject([
		{ action: "updated", changes: expect.stringContaining("customerId") },
	]);
});

test("another customer is refused with the units or the site of the one before", async () => {
	const { number, id } = await made();
	const before = await stored(id);
	const moved = { customerId: String(other.customer_id) };
	expect(await save(await editForm(north.member, number, moved))).toMatchObject({
		status: 400,
		issues: expect.arrayContaining([
			expect.objectContaining({ path: ["siteId"] }),
			expect.objectContaining({ path: ["equipmentIds"] }),
		]),
	});
	expect(await stored(id)).toEqual(before);
});

test("a module's refusal undoes the whole edit, a customer change too", async () => {
	const { number, id } = await made();
	const before = await stored(id);
	const form = await editForm(north.member, number, {
		customerId: String(other.customer_id),
		equipmentIds: [String(other.id)],
		siteId: String(other.site_id),
		status: "scheduled",
		modules: using(material.stock + 1),
	});
	expect(await save(form)).toMatchObject({ status: 400 });
	expect(await stored(id)).toEqual(before);
	// It consumed nothing: the same form is saved once it asks for what there is.
	expect(await save({ ...form, modules: using(1) })).toMatchObject({ status: 303 });
	expect(await stockOf()).toBe(material.stock - 1);
});

test("a new order that a module refuses leaves no order, photo or receipt; the retry gets one", async () => {
	const { draftOwner } = await as(north.member, () => data(getOrderFormOptions));
	const clientKey = crypto.randomUUID();
	const description = "Refused, then made";
	const input = newOrder({ clientKey, draftOwner, description, status: "scheduled" });
	const count = () => value('select count(*) from "order" where description = ?', [description]);
	const receipts = () =>
		value("select count(*) from order_creation where client_key = ?", [clientKey]);
	const [before, stock] = [files(), await stockOf()];

	const refused = await create({ ...input, modules: using(stock + 1), photos: [jpeg()] });
	expect(refused).toMatchObject({ status: 400 });
	expect([await count(), await receipts(), await stockOf()]).toEqual([0, 0, stock]);
	expect(files()).toEqual(before);

	const send = () => create({ ...input, modules: using(1), photos: [jpeg()] });
	const first = await send();
	expect(first.data?.number).toBeTruthy();
	const kept = files();
	expect(kept).toHaveLength(before.length + 1);

	// Sent again, it answers the same order: no second one, and no second set of files or stock.
	expect((await send()).data).toEqual(first.data);
	expect([await count(), await receipts(), await stockOf()]).toEqual([1, 1, stock - 1]);
	expect(files()).toEqual(kept);
});

test("a line keeps its agreed price when the form is saved after the list price changed", async () => {
	const { number, id } = await made({ modules: using(2) });
	await rows("update material set unit_price = unit_price + 500 where id = ?", [material.id]);
	try {
		const form = await editForm(north.member, number, { description: "Revised" });
		expect(await save(form)).toMatchObject({ status: 303 });
		expect(
			await rows("select quantity, unit_price from order_line where order_id = ?", [id]),
		).toEqual([{ quantity: 2, unit_price: material.unit_price }]);
	} finally {
		await rows("update material set unit_price = ? where id = ?", [
			material.unit_price,
			material.id,
		]);
	}
});

test("a stale form changes nothing", async () => {
	const { number, id } = await made();
	const stale = await editForm(north.member, number, { description: "From the stale form" });
	expect(await save({ ...stale, description: "Saved first" })).toMatchObject({ status: 303 });
	const before = await stored(id);
	expect(await save(stale)).toMatchObject({ status: 400, issues: [{ name: "version" }] });
	expect(await stored(id)).toEqual(before);
});

test("Undo of a status is refused once the form was saved after it", async () => {
	const { number, id } = await made();
	const { undo: offer } = await as(north.member, () =>
		data(setOrderStatus, { id, status: "scheduled" }),
	);
	const form = await editForm(north.member, number, { status: "in_progress" });
	expect(await save(form)).toMatchObject({ status: 303 });
	expect(await as(north.member, () => call(undo, { token: offer!.token }))).toMatchObject({
		status: 400,
	});
	expect(await value('select status from "order" where id = ?', [id])).toBe("in_progress");
});
