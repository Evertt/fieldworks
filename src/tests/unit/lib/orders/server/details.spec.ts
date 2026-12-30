import { afterAll, beforeAll, expect, test, vi } from "vite-plus/test";

import {
	addDocument,
	editDocument,
	getOrderDocuments,
	deleteDocument,
} from "#lib/orders/documents/documents.remote.ts";
import { getOrder, createOrder, updateOrder } from "#lib/orders/order.remote.ts";
import { demoPdf } from "#lib/server/db/seed/documents.ts";
import { getPortalOrder } from "#routes/(mobile)/(customer)/portal/customer.remote.ts";
import { getMyOrder } from "#routes/(mobile)/(engineer)/my/engineer.remote.ts";
import { GET } from "#routes/documents/order/[id]/+server.ts";
import { versionOf } from "#unit/lib/server/activity/version.test-support.ts";
import type { Actor } from "#unit/lib/server/harness/actors.ts";
import {
	as,
	data,
	organizationId,
	rows,
	shltr,
	south,
	submit,
	value,
} from "#unit/lib/server/harness/index.ts";

import { editForm } from "./order-form.test-support.ts";

const settings = await vi.hoisted(async () => {
	const [fs, os, path] = await Promise.all([
		import("node:fs"),
		import("node:os"),
		import("node:path"),
	]);
	return { photosFolder: fs.mkdtempSync(path.join(os.tmpdir(), "order-documents-")) };
});
vi.mock("#lib/server/files/settings.ts", () => ({ fileSettings: settings }));

afterAll(async () => {
	const { rmSync } = await import("node:fs");
	rmSync(settings.photosFolder, { recursive: true, force: true });
});

let number: string;
let id: number;
let siteId: number;
const details = {
	customerReference: "Client-24",
	purchaseNumber: "PO-24",
	contactName: "Dispatch",
	contactPhone: "+31612345678",
	contactEmail: "dispatch@example.org",
	planningRemarks: "Internal",
	customerRemarks: "Clear driveway",
};
beforeAll(async () => {
	const tenant = organizationId("shltr");
	const engineerId = await value<number>(
		"select e.id from engineer e join user u on e.user_id=u.id where u.email=? and e.organization_id=?",
		[shltr.engineer.email, tenant],
	);
	const [site] = await rows<{ id: number; customer_id: number }>(
		"select s.id,s.customer_id from customer_site s join customer c on c.id=s.customer_id where c.organization_id=? and c.name='Riedel B.V.' order by s.id",
		[tenant],
	);
	siteId = site.id;
	const result = await as(shltr.member, () =>
		submit(createOrder, {
			...details,
			customerId: String(site.customer_id),
			siteId: String(siteId),
			engineerId: String(engineerId),
			type: "inspection",
			status: "scheduled",
			priority: "normal",
			description: "Survey",
			scheduledFor: "2027-01-21",
			scheduledTime: "10:00",
			scheduledUntil: "2027-01-21",
			untilTime: "11:00",
			laborHours: 1,
		}),
	);
	expect(result).toMatchObject({ status: 303 });
	number = result.location!.split("/").pop()!;
	id = (await as(shltr.member, () => data(getOrder, number))).order.id;
});
test("a unitless visit keeps its site and window, with private details only for the office and engineer", async () => {
	const office = await as(shltr.member, () => data(getOrder, number));
	expect(office.order).toMatchObject({ ...details, siteId });
	const field = await as(shltr.engineer, () => data(getMyOrder, number));
	expect(field.order).toMatchObject(details);
	const portal = await as(shltr.customer, () => data(getPortalOrder, number));
	for (const page of [field, portal]) {
		expect(page.sites.map((s) => s.id)).toEqual([siteId]);
		expect(page.order.scheduledFor!.until(page.order.scheduledUntil!).total("minutes")).toBe(60);
	}
	expect(portal.order).toMatchObject({
		customerReference: details.customerReference,
		customerRemarks: details.customerRemarks,
	});
	for (const key of [
		"purchaseNumber",
		"contactName",
		"contactEmail",
		"contactPhone",
		"planningRemarks",
		"externalId",
	])
		expect(portal.order).not.toHaveProperty(key);
});
test("an import key is unique only within its tenant", async () => {
	const set = (key: number) =>
		rows('update "order" set external_id=? where id=?', ["external-24", key]);
	await set(id);
	expect((await as(shltr.member, () => data(getOrder, number))).order).not.toHaveProperty(
		"externalId",
	);
	const other = await value<number>(
		'select id from "order" where organization_id=? and id!=? limit 1',
		[organizationId("shltr"), id],
	);
	await expect(set(other)).rejects.toThrow(/UNIQUE/);
	await set(
		await value<number>('select id from "order" where organization_id=? limit 1', [
			organizationId("south"),
		]),
	);
	expect((await as(shltr.engineer, () => data(getMyOrder, number))).order).not.toHaveProperty(
		"externalId",
	);
});
test("rejects foreign sites and incomplete or reversed windows", async () => {
	const foreign = await value<number>(
		"select id from customer_site where organization_id=? limit 1",
		[organizationId("south")],
	);
	for (const changes of [{ siteId: String(foreign) }, { untilTime: "" }, { untilTime: "09:00" }]) {
		const form = await editForm(shltr.member, number, changes);
		expect(
			(await as(shltr.member, () => submit(updateOrder, form))).issues?.length,
		).toBeGreaterThan(0);
	}
});
test("edits and logs the visit without replacing the import key", async () => {
	const key = () => value<string>('select external_id from "order" where id=?', [id]);
	const before = await key();
	const form = await editForm(shltr.member, number, { planningRemarks: "Revised", siteId: "" });
	expect(await as(shltr.member, () => submit(updateOrder, form))).toMatchObject({ status: 303 });
	expect((await as(shltr.member, () => data(getOrder, number))).order).toMatchObject({
		...details,
		planningRemarks: "Revised",
		siteId: null,
	});
	expect(await key()).toBe(before);
	expect(
		JSON.parse(
			await value<string>(
				"select changes from activity where subject_type='order' and subject_id=? order by id desc limit 1",
				[String(id)],
			),
		),
	).toMatchObject({ siteId: [siteId, null], planningRemarks: ["Internal", "Revised"] });
});
test("only the office can share and withdraw a document, including by direct URL", async () => {
	const title = "Access plan";
	const upload = await as(shltr.member, () =>
		submit(addDocument, {
			orderId: String(id),
			title,
			file: new File([demoPdf([title])], "plan.pdf", { type: "application/pdf" }),
		}),
	);
	expect(upload).toMatchObject({ status: 200 });
	const list = async (actor: Actor) =>
		(await as(actor, () => data(getOrderDocuments, number))).documents;
	const [doc] = await list(shltr.engineer);
	expect(doc).toMatchObject({ title, customerVisible: false });
	const key = String(doc.id);
	const get = (actor: Actor) =>
		as(actor, async () => {
			const res = await GET({ params: { id: key } } as never);
			await res.arrayBuffer();
			return res.status;
		});
	expect(await get(shltr.engineer)).toBe(200);
	expect(await list(shltr.customer)).toEqual([]);
	await expect(get(shltr.customer)).rejects.toMatchObject({ status: 404 });
	const share = {
		version: await versionOf(shltr.member, "order_document", Number(key)),
		id: key,
		title,
		customerVisible: true,
	};
	expect(await as(shltr.engineer, () => submit(editDocument, share))).toMatchObject({
		status: 403,
	});
	expect(await as(shltr.member, () => submit(editDocument, share))).toMatchObject({ status: 200 });
	expect(await list(shltr.customer)).toHaveLength(1);
	expect(await get(shltr.customer)).toBe(200);
	await expect(get(south.owner)).rejects.toMatchObject({ status: 404 });
	await as(shltr.member, async () =>
		submit(editDocument, {
			version: await versionOf(shltr.member, "order_document", Number(key)),
			id: key,
			title,
		}),
	);
	await expect(get(shltr.customer)).rejects.toMatchObject({ status: 404 });
	await as(shltr.member, () => submit(deleteDocument, { id: key }));
	expect(await list(shltr.member)).toEqual([]);
});
