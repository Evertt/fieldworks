import { expect, test } from "vite-plus/test";

import { useApp, organizations, mobileViewport, value } from "#e2e/app.ts";

const app = useApp({ viewport: mobileViewport });
test("the planner changes a booking on a phone and finds the visit on its new day", async () => {
	const { page } = app;
	page.setDefaultTimeout(15000);
	const number = await value<string>(
		`select number from "order" where organization_id=? and status='scheduled' and engineer_id is not null and scheduled_for is not null order by id limit 1`,
		[organizations.north.id],
	);
	await app.go("/planner/" + number);
	await page.getByRole("button", { name: "Change planning", exact: true }).click();
	const dialog = page.getByRole("dialog");
	await dialog.locator('input[type="date"]').fill("2033-06-07");
	const answer = await app.submit(dialog.getByRole("button", { name: "Plan", exact: true }));
	expect(answer).not.toContain("issues");
	await app.go("/planner/day?on=2033-06-07");
	await page.locator('[data-order="' + number + '"]').waitFor();
});
