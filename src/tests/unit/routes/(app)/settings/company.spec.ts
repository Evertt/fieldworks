import { expect, test } from "vite-plus/test";

import { getCompany, saveCompany } from "#lib/company/remotes.ts";
import {
	as,
	data,
	north,
	south,
	submit,
	value,
	organizationId,
} from "#unit/lib/server/harness/index.ts";
const details = {
	address: "Example 1",
	phone: "+31 700000000",
	email: "test@example.org",
	website: "example.org",
	registration: "12345",
	vatNumber: "VAT123",
};
test("only managers change their own public letterhead and bad logos roll back", async () => {
	expect((await as(north.member, () => submit(saveCompany, details))).status).toBe(403);
	expect((await as(north.owner, () => submit(saveCompany, details))).status).toBe(200);
	expect(
		await as(north.owner, () => submit(saveCompany, { ...details, version: "0", address: "Old" })),
	).toMatchObject({ status: 400, issues: [{ path: ["version"] }] });
	expect(await as(north.member, () => data(getCompany))).toMatchObject(details);
	expect((await as(south.owner, () => data(getCompany))).address).toBeNull();
	expect(
		(
			await as(north.owner, () =>
				submit(saveCompany, {
					...details,
					address: "Bad",
					logo: new File(["oops"], "bad.jpg", { type: "image/jpeg" }),
				}),
			)
		).status,
	).toBe(400);
	expect((await as(north.owner, () => data(getCompany))).address).toBe(details.address);
	expect(
		await value(
			"select count(*) from activity where organization_id=? and subject_type='company'",
			[organizationId("north")],
		),
	).toBe(1);
});
