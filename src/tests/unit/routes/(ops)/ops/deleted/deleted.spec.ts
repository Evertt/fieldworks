/** Customer service's "Recently deleted": who may use it, in which organization, and what it logs. */
import { beforeEach, expect, test, vi } from "vite-plus/test";

import { getSubjectActivity } from "#lib/components/activity/activity.remote.ts";
import { removeCustomer } from "#lib/customers/server/customers.ts";
import { deletedList, REASON_MAX } from "#lib/undo/deleted/deleted-list.ts";
import {
	eraseDeletedOf,
	getDeletedFacetsOf,
	getDeletedOf,
	getOrganization,
	getOrganizations,
	restoreDeletedOf,
} from "#routes/(ops)/ops/deleted/deleted.remote.ts";
import type { Actor } from "#unit/lib/server/harness/actors.ts";
import {
	as,
	call,
	data,
	north,
	organizationId,
	shltr,
	south,
	value,
} from "#unit/lib/server/harness/index.ts";
import { keptOf } from "#unit/lib/server/undo/round-trip.test-support.ts";

const settings = vi.hoisted(() => ({ developers: [] as string[] }));
vi.mock("#lib/server/bug-reports/settings.ts", () => ({ bugReportSettings: settings }));

// SHLTR's planner: no manager at home, and no member of North or South.
const developer = shltr.member;
beforeEach(() => {
	settings.developers = [developer.email.toLowerCase()];
});

const organization: string = organizationId("north");
const where = { q: "", filters: {} };
const query: Parameters<typeof getDeletedOf>[0]["query"] = {
	...where,
	sort: [{ id: "deletedOn", desc: true }],
	group: null,
	pageIndex: 0,
	pageSize: deletedList.pageSize,
};
const reason = "Asked by phone";

/** A customer of `owner`'s organization, deleted: its id and its deletion's. */
async function deleted(owner: Actor, code: string) {
	const customer = await value<number>(
		"insert into customer(organization_id,code,name,contact_name,email,phone,city,country,segment) values(?,?,'Restore','Jo','jo@example.com','1','Ede','NL','industrial') returning id",
		[organizationId(owner.organization), code],
	);
	await as(owner, () => removeCustomer(customer));
	return { customer, id: await keptOf("customer", customer) };
}

const kept = (id: number) => value<number>("select count(*) from deletion where id=?", [id]);

test("is a 404 for everyone but a developer, that organization's own managers too", async () => {
	const { id } = await deleted(north.owner, "GATED");
	const change = { organization, target: { ids: [id] }, reason };
	for (const actor of [north.owner, north.admin, north.member, south.owner]) {
		await as(actor, async () => {
			for (const answer of [
				await call(getOrganizations),
				await call(getOrganization, organization),
				await call(getDeletedOf, { organization, query }),
				await call(getDeletedFacetsOf, { organization, where }),
				await call(restoreDeletedOf, change),
				await call(eraseDeletedOf, change),
			])
				expect(answer).toMatchObject({ status: 404 });
		});
	}
	expect(await kept(id)).toBe(1);
});

test("an unknown organization is a 404", async () => {
	const nowhere = { organization: "nowhere" };
	await as(developer, async () => {
		for (const answer of [
			await call(getOrganization, "nowhere"),
			await call(getDeletedOf, { ...nowhere, query }),
			await call(getDeletedFacetsOf, { ...nowhere, where }),
			await call(restoreDeletedOf, { ...nowhere, target: { ids: [1] }, reason }),
			await call(eraseDeletedOf, { ...nowhere, target: { ids: [1] }, reason }),
		])
			expect(answer).toMatchObject({ status: 404 });
	});
});

test("refuses to work without a reason, or with a very long one", async () => {
	const { id } = await deleted(north.owner, "REASONLESS");
	for (const given of ["", "  ", "x".repeat(REASON_MAX + 1)]) {
		for (const command of [restoreDeletedOf, eraseDeletedOf]) {
			expect(
				await as(developer, () =>
					call(command, { organization, target: { ids: [id] }, reason: given }),
				),
			).toMatchObject({ status: 400 });
		}
	}
	expect(await kept(id)).toBe(1);
});

test("shows and changes the chosen organization's records only", async () => {
	const ofNorth = await deleted(north.owner, "OF-NORTH");
	const ofSouth = await deleted(south.owner, "OF-SOUTH");
	await as(developer, async () => {
		expect((await data(getOrganizations)).map(({ id }) => id)).toContain(organization);
		expect(await data(getOrganization, organization)).toEqual({
			name: "Fieldworks Noord",
			slug: "north",
		});
		const names = async (key: "north" | "south") =>
			(await data(getDeletedOf, { organization: organizationId(key), query })).rows.map(
				(row) => row.name,
			);
		expect(await names("north")).toContain("OF-NORTH");
		expect(await names("north")).not.toContain("OF-SOUTH");
		expect(await names("south")).toEqual(["OF-SOUTH"]);
		expect(
			(await data(getDeletedFacetsOf, { organization: organizationId("south"), where })).counts
				.kind,
		).toEqual({ customer: 1 });
		for (const command of [restoreDeletedOf, eraseDeletedOf]) {
			expect(
				await data(command, { organization, target: { ids: [ofSouth.id] }, reason }),
			).toMatchObject({ done: 0, missing: 1 });
		}
	});
	expect(await kept(ofNorth.id)).toBe(1);
	expect(await kept(ofSouth.id)).toBe(1);
});

test("the organization reads who did it and why, in the record's history", async () => {
	const name = await value<string>("select name from user where email=?", [developer.email]);
	for (const [command, action] of [
		[restoreDeletedOf, "restored"],
		[eraseDeletedOf, "erased"],
	] as const) {
		const { customer, id } = await deleted(north.owner, `LOGGED-${action}`);
		const result = await as(developer, () =>
			data(command, { organization, target: { ids: [id] }, reason: `  ${reason} ` }),
		);
		expect(result).toMatchObject({ done: 1, missing: 0 });
		expect(result.link).toBeUndefined();
		const [entry] = await as(north.owner, () =>
			data(getSubjectActivity, { type: "customer", id: String(customer) }),
		);
		expect(entry).toMatchObject({ action, note: `Customer service: ${reason}` });
		expect(JSON.stringify(entry)).toContain(name);
	}
});
