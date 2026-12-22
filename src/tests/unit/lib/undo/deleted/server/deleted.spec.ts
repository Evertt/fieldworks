import { expect, test } from "vite-plus/test";

import { removeCustomer } from "#lib/customers/server/customers.ts";
import { removeOrder } from "#lib/orders/server/operations.ts";
import { deletedList } from "#lib/undo/deleted/deleted-list.ts";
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

test("rows, counts and all matching respect tenant, expiry, kind and module access even without log entries", async () => {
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
		expect(await as(north.owner, () => data(eraseDeleted, { matching: where }))).toMatchObject({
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

test("a restore with a missing part warns and still links to the restored record", async () => {
	const customer = await addCustomer("PARTIAL");
	await rows(
		"insert into user(id,name,email,email_verified,created_at,updated_at) values('former','Former','former@example.com',1,0,0)",
	);
	await rows(
		"insert into portal_contact(organization_id,customer_id,email,user_id) values(?,?,'former@example.com','former')",
		[org, customer],
	);
	await as(north.owner, () => removeCustomer(customer));
	await rows("delete from user where id='former'");
	const id = await keptOf("customer", customer);
	const result = await as(north.owner, () => data(restoreDeleted, { ids: [id] }));
	expect(result).toMatchObject({
		done: 1,
		skipped: [],
		warning: m.settings_deleted_left_out(),
		link: { type: "customer", target: { label: "PARTIAL" } },
	});
});

test.each([false, true])(
	"restores a dependent order and customer together (reverse deletion timestamps: %s)",
	async (reverse) => {
		const code = reverse ? "RETRY" : "FIRST";
		const customer = await addCustomer(code);
		const order = await value<number>(
			`insert into "order"(organization_id,number,customer_id,type,status,priority,description) values(?,?,?,'repair','quote','normal','Test') returning id`,
			[org, reverse ? "ORD-2026-79001" : "ORD-2026-79002", customer],
		);
		await as(north.owner, async () => {
			await removeOrder(order);
			await removeCustomer(customer);
		});
		const ids = [await keptOf("order", order), await keptOf("customer", customer)];
		if (reverse) {
			await rows("update deletion set created_at=created_at+60 where id=?", [ids[0]]);
			ids.reverse();
		}
		const result = await as(north.owner, () => data(restoreDeleted, { ids }));
		expect(result).toMatchObject({ done: 2, skipped: [], missing: 0 });
		expect(result.warning).toBeUndefined();
		expect(await value('select customer_id from "order" where id=?', [order])).toBe(customer);
	},
);
