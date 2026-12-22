import { expect, test } from "vite-plus/test";

import { removeCustomer } from "#lib/customers/server/customers.ts";
import { removeOrder } from "#lib/orders/server/operations.ts";
import { deletedList } from "#lib/undo/deleted/deleted-list.ts";
import { changeDeletions } from "#lib/undo/deleted/server/deleted.ts";
import {
	getDeleted,
	getDeletedFacets,
	restoreDeleted,
	eraseDeleted,
} from "#routes/(app)/settings/deleted/deleted.remote.ts";
import {
	as,
	call,
	data,
	north,
	south,
	organizationId,
	rows,
	value,
	withoutModule,
} from "#unit/lib/server/harness/index.ts";
import { keptOf } from "#unit/lib/server/undo/round-trip.test-support.ts";

const org = organizationId("north");
const query: Parameters<typeof getDeleted>[0] = {
	q: "",
	filters: {},
	sort: [{ id: "deletedOn", desc: true }],
	group: null,
	pageIndex: 0,
	pageSize: deletedList.pageSize,
};

test("rows, counts and actions respect tenant, expiry, kind and module access even without log entries", async () => {
	const add = (name: string, type = "order", tenant = org, seconds = 300) =>
		value<number>(
			"insert into deletion(organization_id,subject_type,subject_id,subject_label,entry_id,kept_until) values(?,?,1,?,-1,unixepoch()+?) returning id",
			[tenant, type, name, seconds],
		);
	const id = await add("Kept order");
	await add("Kept material", "material");
	await add("Kept expired", "order", org, -1);
	await add("Kept South", "order", organizationId("south"));
	const where = { q: "kept", filters: {} };
	const list = () => as(north.admin, () => data(getDeleted, { ...query, ...where }));
	expect((await list()).rows.map((row) => row.name)).toEqual(["Kept material", "Kept order"]);
	expect(
		(
			await as(north.owner, () =>
				data(getDeleted, { ...query, ...where, filters: { kind: ["order"] } }),
			)
		).rows,
	).toMatchObject([{ id, by: null }]);
	for (const command of [restoreDeleted, eraseDeleted]) {
		expect(await as(south.owner, () => data(command, { ids: [id] }))).toMatchObject({
			done: 0,
			missing: 1,
		});
		expect(await as(north.member, () => call(command, { ids: [id] }))).toMatchObject({
			status: 403,
		});
	}
	await withoutModule("north", "materials", async () => {
		expect((await list()).rows).toMatchObject([{ id }]);
		const facets = await as(north.owner, () => data(getDeletedFacets, where));
		expect(facets.types).not.toContain("material");
		expect(facets.counts.kind).toEqual({ order: 1 });
		expect(await as(north.owner, () => call(eraseDeleted, { matching: where }))).toMatchObject({
			status: 400,
		});
		expect(await as(north.owner, () => data(eraseDeleted, { ids: [id] }))).toMatchObject({
			done: 1,
		});
	});
	expect((await list()).rows.map((row) => row.name)).toEqual(["Kept material"]);
});

const addCustomer = (code: string) =>
	value<number>(
		"insert into customer(organization_id,code,name,contact_name,email,phone,city,country,segment) values(?,?,'Restore','Jo','jo@example.com','1','Ede','NL','industrial') returning id",
		[org, code],
	);

async function incomplete(code: string) {
	const customer = await addCustomer(code);
	await rows(
		"insert into user(id,name,email,email_verified,created_at,updated_at) values('former','Former','former@example.com',1,0,0)",
	);
	await rows(
		"insert into portal_contact(organization_id,customer_id,email,user_id) values(?,?,'former@example.com','former')",
		[org, customer],
	);
	await as(north.owner, () => removeCustomer(customer));
	await rows("delete from user where id='former'");
	return keptOf("customer", customer);
}

test("a restore warns by name and still links to the restored record", async () => {
	const id = await incomplete("PARTIAL");
	const result = await as(north.owner, () => data(restoreDeleted, { ids: [id] }));
	expect(result).toMatchObject({
		done: 1,
		skipped: [],
		warning: m.settings_deleted_left_out({ labels: "PARTIAL" }),
		link: { type: "customer", target: { label: "PARTIAL" } },
	});
});

test("several restores name only the incomplete one and report the skipped record's reason", async () => {
	await incomplete("MANY-PARTIAL");
	for (const code of ["MANY-WHOLE", "MANY-TAKEN"]) {
		const id = await addCustomer(code);
		await as(north.owner, () => removeCustomer(id));
	}
	await addCustomer("MANY-TAKEN");
	const result = await as(north.owner, () =>
		data(restoreDeleted, { matching: { q: "MANY-", filters: { kind: ["customer"] } } }),
	);
	expect(result).toMatchObject({
		done: 2,
		warning: m.settings_deleted_left_out({ labels: "MANY-PARTIAL" }),
		skipped: [{ label: "MANY-TAKEN", reason: m.common_restore_in_use({ label: "MANY-TAKEN" }) }],
	});
	expect(result.link).toBeUndefined();
});

test("a warning lists five incomplete records and counts the rest", async () => {
	const ids: number[] = [];
	for (let i = 1; i <= 6; i++) ids.push(await incomplete(`LEFT-${i}`));
	const result = await as(north.owner, () => data(restoreDeleted, { ids }));
	expect(result.warning).toBe(
		m.settings_deleted_left_out({ labels: "LEFT-6, LEFT-5, LEFT-4, LEFT-3, LEFT-2, and 1 more" }),
	);
});

test("the shared action defaults to no office link", async () => {
	const customer = await addCustomer("NOLINK");
	await as(north.owner, () => removeCustomer(customer));
	const id = await keptOf("customer", customer);
	const result = await as(north.owner, () => changeDeletions("restore", { ids: [id] }));
	expect(result.done).toBe(1);
	expect(result.link).toBeUndefined();
});

test("restores the newest deletion first even when the dependent order was picked first", async () => {
	const customer = await addCustomer("ZLAST");
	const order = await value<number>(
		`insert into "order"(organization_id,number,customer_id,type,status,priority,description) values(?,?,?,'repair','quote','normal','Test') returning id`,
		[org, "ORD-2026-79002", customer],
	);
	await as(north.owner, async () => {
		await removeOrder(order);
		await removeCustomer(customer);
	});
	const ids = [await keptOf("order", order), await keptOf("customer", customer)];
	const result = await as(north.owner, () => data(restoreDeleted, { ids }));
	expect(result).toMatchObject({ done: 2, skipped: [], missing: 0 });
	expect(result.warning).toBeUndefined();
	expect(await value('select customer_id from "order" where id=?', [order])).toBe(customer);
});
