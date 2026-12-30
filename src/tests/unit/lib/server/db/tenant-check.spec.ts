import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { idInTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { customer } from "#lib/server/db/schema.ts";
import { tablesWithoutTenant, tenantCheck } from "#lib/server/db/tenant-check.ts";
import { as, north } from "#unit/lib/server/harness/index.ts";

const tenantTables = new Set(["component", "component_checkpoint"]);
const found = (query: string) => tablesWithoutTenant(query, tenantTables);

describe("a statement on a tenant's table", () => {
	it.each([
		['select "id" from "component" where "component"."id" = ?', ["component"]],
		['update "component" set "name" = ? where "component"."id" = ?', ["component"]],
		['delete from "component" where "component"."id" = ?', ["component"]],
		// Tied to each other, but to no tenant.
		[
			`select 1 from "component" inner join "component_checkpoint" on
			 "component"."organization_id" = "component_checkpoint"."organization_id"`,
			["component", "component_checkpoint"],
		],
		// Reading the column, setting it or sorting by it is no condition on it.
		['select "organization_id" from "component" order by "organization_id"', ["component"]],
		// Nor is a text that looks like one.
		[`select 1 from "component" where "name" = '"organization_id" = ?'`, ["component"]],
		["select count(*) from component", ["component"]],
		['insert into "log" ("n") select count(*) from "component"', ["component"]],
	])("names no tenant: %s", (query, tables) => {
		expect(found(query)).toEqual(tables);
	});

	it.each([
		'select "id" from "component" where ("component"."id" = ? and "component"."organization_id" = ?)',
		'delete from "component" where "component"."organization_id" in (select value from json_each(?))',
		'select 1 from "component" "c" where "c"."organization_id" = \'org-north\'',
		// A row that's added has its tenant, which the column requires.
		'insert into "component" ("organization_id", "name") values (?, ?)',
		'insert into "component" ("id") values (?) on conflict do update set "name" = ?',
		// Not a tenant's.
		'select "id" from "user" where "id" = ?',
		"begin",
	])("passes: %s", (query) => {
		expect(found(query)).toEqual([]);
	});

	it("isn't scoped by setting its tenant", () => {
		expect(found('update "component" set "organization_id" = ? where "id" = ?')).toEqual([
			"component",
		]);
	});
});

describe("the exceptions", () => {
	const tables = new Set(["equipment", "customer", "order"]);

	it("lets a unit be found by its QR code, and only the unit", () => {
		for (const code of ["qr_token", "old_qr_code"]) {
			const query = `select 1 from "equipment" where "equipment"."${code}" = ?`;
			expect(tablesWithoutTenant(query, tables)).toEqual([]);
		}
		expect(
			tablesWithoutTenant(
				'select 1 from "equipment" join "customer" on true where "equipment"."qr_token" = ?',
				tables,
			),
		).toEqual(["customer"]);
		// Reading the code isn't looking it up.
		expect(tablesWithoutTenant('select "qr_token" from "equipment"', tables)).toEqual([
			"equipment",
		]);
	});

	it("lets a statement ask for no row at all, but not a part of one", () => {
		for (const query of [
			'select "id" from "customer" where 0',
			'select "id" from "customer" where 0 order by "customer"."name"',
		]) {
			expect(tablesWithoutTenant(query, tables)).toEqual([]);
		}
		for (const query of [
			'select "id" from "customer" where 0 or "id" = ?',
			'select "id" from "customer" where "id" not in (select "id" from "customer" where 0)',
			'select "id" from "customer" union select "id" from "customer" where 0',
			'delete from "customer" where 0',
		]) {
			expect(tablesWithoutTenant(query, tables)).toEqual(["customer"]);
		}
	});
});

describe("the check", () => {
	const unscoped = 'select "id" from "component" where "id" = ?';

	it("throws where it refuses", () => {
		const check = tenantCheck({ tables: tenantTables, refuse: true, report: () => {} });
		expect(() => check(unscoped)).toThrow(/names no tenant.*component/);
		// Again: what it found once isn't forgotten.
		expect(() => check(unscoped)).toThrow(/names no tenant/);
	});

	it("reports each statement once elsewhere, and lets it run", () => {
		const report = vi.fn();
		const check = tenantCheck({ tables: tenantTables, refuse: false, report });
		check(unscoped);
		check(unscoped);
		check('select "id" from "component" where "organization_id" = ?');
		expect(report.mock.calls).toEqual([[["component"], unscoped]]);
	});

	it("holds the app's own database to it", async () => {
		await expect(
			db.select({ id: customer.id }).from(customer).where(eq(customer.id, 1)),
		).rejects.toThrow(/names no tenant/);
		await as(north.owner, () =>
			db.select({ id: customer.id }).from(customer).where(idInTenant(customer, 1)),
		);
	});
});
