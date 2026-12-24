import { test, expect } from "vite-plus/test";

import { getBudget, saveBudget } from "#lib/customers/budget.remote.ts";
import { dueIn } from "#lib/customers/server/budget.ts";
import { momentSeconds } from "#lib/dates.ts";
import {
	as,
	north,
	south,
	value,
	rows,
	organizationId,
	call,
	submit,
	data,
} from "#unit/lib/server/harness/index.ts";

test("calendar cycles start after installation and a manual date takes precedence", () => {
	const unit = {
		installedAt: Temporal.PlainDate.from("2024-02-29"),
		replacementMonths: 3,
		replaceOn: null,
	};
	expect(dueIn(2023, unit)).toBe(0);
	expect(dueIn(2024, unit)).toBe(3);
	expect(dueIn(2025, unit)).toBe(4);
	expect(dueIn(2025, { ...unit, replacementMonths: 0 })).toBeNull();
	const manual = { ...unit, replaceOn: Temporal.PlainDate.from("2025-01-01") };
	expect(dueIn(2024, manual)).toBe(0);
	expect(dueIn(2025, manual)).toBe(1);
	expect(dueIn(2026, manual)).toBe(0);
});

const org = organizationId("north");
const year = 2036;
const code = "BUDGET-TEST";

test("one customer, local calendar, contract months and current net order prices", async () => {
	const id = await value<number>(
		"insert into customer(organization_id,code,name,contact_name,email,phone,city,country,segment) values(?,?,'Plan','Desk','','','','','small_business') returning id",
		[org, code],
	);
	const site = await value<number>(
		"insert into customer_site(organization_id,customer_id,name,city,country) values(?,?,'Main','','') returning id",
		[org, id],
	);
	for (const [serial, status, months, price] of [
		["B-1", "operational", 6, 1001],
		["B-2", "decommissioned", 6, 90000],
		["B-3", "operational", null, 444],
		["B-4", "operational", 12, null],
	] as const) {
		await rows(
			"insert into equipment(organization_id,serial_number,model,manufacturer,category_id,status,customer_id,site_id,installed_at,warranty_until,replacement_months,price) select organization_id,?,'Test','Example',id,?,?,?,'2035-08-31','2036-08-31',?,? from equipment_category where organization_id=? limit 1",
			[serial, status, id, site, months, price, org],
		);
	}
	await rows(
		"insert into contract(organization_id,number,customer_id,level,starts_on,ends_on,monthly_fee,response_hours) values(?,'BUDGET',?,'basic','2035-12-31','2036-02-29',101,24)",
		[org, id],
	);
	const jan = momentSeconds(Temporal.Instant.from("2035-12-31T23:00Z"));
	const end = momentSeconds(Temporal.Instant.from("2036-12-31T23:00Z"));
	for (const [status, hours, at] of [
		["completed", 1, jan],
		["scheduled", 2, jan],
		["invoiced", 3, end],
		["cancelled", 4, jan],
		["quote", 5, jan],
	] as const) {
		await rows(
			`insert into "order"(organization_id,number,customer_id,type,status,priority,description,scheduled_for,completed_at,labor_hours) values(?,?,?,'repair',?,'normal','Estimate',?,?,?)`,
			[org, "BUDGET-" + status, id, status, at, at, hours],
		);
	}
	const input = { year: String(year), customerId: String(id), amount: 280.01, maintenance: 3.01 };
	const scope = { year, code };
	for (const actor of [north.member, north.customer, north.engineer])
		expect((await as(actor, () => submit(saveBudget, input))).status).toBe(403);
	for (const actor of [north.engineer, north.customer])
		expect((await as(actor, () => call(getBudget, scope))).status).toBe(403);
	expect((await as(south.owner, () => submit(saveBudget, input))).status).toBe(404);
	expect((await as(south.owner, () => call(getBudget, scope))).status).toBe(404);
	expect((await as(north.owner, () => submit(saveBudget, { ...input, amount: -1 }))).status).toBe(
		400,
	);
	expect((await as(north.owner, () => submit(saveBudget, input))).status).toBe(200);
	const forecast = await as(north.member, () => data(getBudget, scope));
	expect(forecast).toMatchObject({
		amount: 28001,
		maintenance: 301,
		contracts: 202,
		completed: 8500,
		planned: 17000,
		total: 28005,
		remaining: -4,
		replacements: {
			cost: 2002,
			unknown: 2,
			due: [
				{ serial: "B-1", count: 2, amount: 2002 },
				{ serial: "B-4", count: 1, amount: null },
			],
		},
	});
	const utc = await as(north.member, () => data(getBudget, scope), { timeZone: "UTC" });
	expect(utc).toMatchObject({ completed: 25500, planned: 0 });
	expect(
		(
			await as(north.admin, () =>
				submit(saveBudget, { ...input, version: String(forecast.version), amount: 300 }),
			)
		).status,
	).toBe(200);
	expect(
		await as(north.admin, () =>
			submit(saveBudget, { ...input, version: String(forecast.version) }),
		),
	).toMatchObject({ status: 400, issues: [{ path: ["version"] }] });
	expect((await as(north.member, () => data(getBudget, scope))).remaining).toBe(1995);
	expect(
		await value(
			"select count(*) from activity where organization_id=? and subject_type='annual_budget' and parent_id=?",
			[org, String(id)],
		),
	).toBe(2);
	expect((await as(north.member, () => data(getBudget, { code: null, year }))).other).toBe(301);
});

test("one independent company limit per tenant and year, zero differs from unset", async () => {
	const scope = { year: 2037, code: null };
	const input = { year: "2037", customerId: "", amount: 0, maintenance: 0 };
	for (const amount of [50, 0])
		expect(
			(
				await as(north.owner, async () =>
					submit(saveBudget, {
						...input,
						version: String((await data(getBudget, scope)).version),
						amount,
					}),
				)
			).status,
		).toBe(200);
	expect((await as(north.member, () => data(getBudget, scope))).amount).toBe(0);
	expect((await as(south.owner, () => data(getBudget, scope))).amount).toBeNull();
	expect(
		await value("select count(*) from annual_budget where organization_id=? and year=2037", [org]),
	).toBe(1);
	const version = String((await as(north.owner, () => data(getBudget, scope))).version);
	expect(
		(
			await as(north.owner, () =>
				submit(saveBudget, { year: "2037", customerId: "", maintenance: 1, version }),
			)
		).status,
	).toBe(200);
	expect((await as(north.member, () => data(getBudget, scope))).amount).toBeNull();
});
