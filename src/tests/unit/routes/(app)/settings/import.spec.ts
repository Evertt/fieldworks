import { expect, test } from "vite-plus/test";

import { getSheets, importSheet } from "#routes/(app)/settings/import/import.remote.ts";
import {
	as,
	north,
	south,
	value,
	data,
	call,
	withoutModule,
	organizationId,
} from "#unit/lib/server/harness/index.ts";
const run = (target: string, text: string, confirm = true) =>
	as(north.owner, () => data(importSheet, { target, text, confirm }));
const customers =
	'\uFEFFcode,name,contact,phone,email,site,address,postal,city,country\r\nCSV-1,"Test, ""Two""",A,,,Office,"A\nB",,Delft,NL\r\nCSV-1,"Test, ""Two""",A,,,Shop,,,Delft,NL';
const count = () =>
	value("select count(*) from customer where code='CSV-1' and organization_id=?", [
		organizationId("north"),
	]);
test("preview, atomic failure, repeat customer and site updates, tenant and manager boundaries", async () => {
	const preview = await run("customers", customers, false);
	expect(preview.rows.map((r) => r.line)).toEqual([2, 4]);
	expect(await count()).toBe(0);
	expect(
		(await run("customers", customers.replace("Shop", "Office"))).rows[1].problem,
	).toBeTruthy();
	expect((await run("customers", customers + '\n"oops')).rows[2].problem).toBeTruthy();
	expect(await count()).toBe(0);
	expect((await run("customers", customers)).saved).toBe(true);
	expect(
		(await run("customers", customers.replaceAll("Delft", "Gouda"))).rows.every((r) => r.existing),
	).toBe(true);
	expect(await count()).toBe(1);
	expect(
		await value(
			"select count(*) from customer_site where customer_id=(select id from customer where code='CSV-1') and city='Gouda'",
		),
	).toBe(2);
	const text =
		"serial,code,site,manufacturer,model,category,installed,name\ncs-1,CSV-1,Shop,Demo,M1,Example,2024-02-29,";
	expect(
		(await as(south.owner, () => data(importSheet, { target: "equipment", text, confirm: true })))
			.saved,
	).toBe(false);
	expect((await run("equipment", text.replace("2024", "2023"))).saved).toBe(false);
	expect((await run("equipment", text)).saved).toBe(true);
	expect((await run("equipment", text.replace("M1", "M2"))).rows[0].existing).toBe(true);
	expect(await value("select model from equipment where serial_number='CS-1'")).toBe("M2");
	expect(
		(
			await as(north.member, () =>
				call(importSheet, { target: "customers", text: customers, confirm: true }),
			)
		).status,
	).toBe(403);
});
test("materials use exact cents, reject conflicting units and require the module", async () => {
	const text = "sku;name;unit;price\nCSV-M;Demo CSV;pcs;1,15";
	expect((await run("materials", text)).saved).toBe(true);
	expect((await run("materials", text.replace("pcs", "kg"))).saved).toBe(false);
	expect((await run("materials", text.replace("1,15", "2.05"))).saved).toBe(true);
	expect(await value("select unit_price from material where sku='CSV-M'")).toBe(205);
	await withoutModule("north", "materials", async () => {
		expect((await as(north.owner, () => data(getSheets))).some((s) => s.key === "materials")).toBe(
			false,
		);
		expect(
			(await as(north.owner, () => call(importSheet, { target: "materials", text, confirm: true })))
				.status,
		).toBe(404);
	});
});
