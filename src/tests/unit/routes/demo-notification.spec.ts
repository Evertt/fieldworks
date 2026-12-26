/** What the mobile app's demo notification says: about an order of whoever asks, in the demo only. */
import { expect, test, vi } from "vite-plus/test";

import { getDemoNotification } from "#routes/demo.remote.ts";
import { as, data, north, shltr, value } from "#unit/lib/server/harness/index.ts";

// (The harness's setup has opened its database by now, by the environment it mocks.)
vi.mock("$app/env/private", async (importOriginal) => ({
	...(await importOriginal<object>()),
	DEMO_SIGN_IN: true,
}));

test("the engineer's is about an open order of theirs", async () => {
	const about = await as(shltr.engineer, () => data(getDemoNotification));
	expect(about).toMatchObject({ title: "New job for you", forEngineer: true });
	expect(
		await value(
			`select u.email from "order" o join engineer e on e.id = o.engineer_id join user u on u.id = e.user_id
			 where o.number = ? and o.organization_id = 'org-shltr'`,
			[about!.number],
		),
	).toBe(shltr.engineer.email);
});

test("the planner's is about a customer's report", async () => {
	const about = await as(shltr.owner, () => data(getDemoNotification));
	expect(about).toMatchObject({ title: "New customer report", forEngineer: false });
});

test("there's none outside the demo", async () => {
	expect(await as(north.engineer, () => data(getDemoNotification))).toBeNull();
});
