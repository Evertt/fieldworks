import { expect, test } from "vite-plus/test";

import { fitsWidth, mobileViewport, useApp, users, value, organizations } from "#e2e/app.ts";
const app = useApp({ user: users.engineer, viewport: mobileViewport });
test("an engineer logs time on the phone and sees the office decision", async () => {
	const { page } = app;
	page.setDefaultTimeout(12000);
	const button = (name: string) => page.getByRole("button", { name, exact: true });
	const dialog = page.getByRole("dialog");
	await app.go("/my");
	await page.getByRole("link", { name: "Hours", exact: true }).click();
	await button("Log other work").click();
	await dialog.getByLabel("Duration (minutes)").fill("75");
	await dialog.getByLabel("Description").fill("Workshop calibration");
	expect(await app.submit(dialog.getByRole("button", { name: "Save", exact: true }))).not.toContain(
		"issues",
	);
	await page.getByText("Workshop calibration").waitFor();
	expect(await fitsWidth(page)).toBe(true);
	await button("Request leave").click();
	await dialog.locator("select").selectOption({ label: "Vakantie · Paid" });
	await dialog.getByLabel("First day").fill("2027-06-08");
	expect(await app.submit(dialog.getByRole("button", { name: "Save", exact: true }))).not.toContain(
		"issues",
	);
	const id = await value<number>(
		"select max(id) from workforce_absence where organization_id=? and start='2027-06-08'",
		[organizations.north.id],
	);
	expect(id).toBeTruthy();
	await app.signIn(users.admin);
	await app.go("/workforce?day=2027-06-08");
	const row = page.locator('[data-absence="' + id + '"]');
	await row.getByRole("button", { name: "Approve" }).click();
	await dialog.getByLabel("Reason").fill("Cover arranged");
	await app.submit(dialog.getByRole("button", { name: "Approve", exact: true }));
	await row.getByText("Cover arranged").waitFor();
	await page.getByRole("link", { name: "Month", exact: true }).click();
	await page.getByRole("link", { name: "Week", exact: true }).waitFor();
	const download = page.waitForEvent("download");
	await page.getByRole("button", { name: "Download as spreadsheet" }).click();
	expect((await download).suggestedFilename()).toBe("workforce-2027-06-01.xlsx");
	const worker = await value<number>("select engineer_id from workforce_absence where id=?", [id]);
	await page.locator('[data-worker="' + worker + '"] summary').click();
	await button("Log other work").click();
	await dialog.getByLabel("Duration (minutes)").fill("45");
	await dialog.getByLabel("Description").fill("Safety checks");
	await app.submit(dialog.getByRole("button", { name: "Save", exact: true }));
	await page.getByText("Safety checks").waitFor();
	await app.go("/schedule?week=2027-06-07");
	await page
		.getByRole("button", { name: /^Schedule ORD-/ })
		.first()
		.click();
	await dialog.getByLabel("Engineer", { exact: true }).selectOption(String(worker));
	await dialog.getByLabel("Date").fill("2027-06-08");
	await dialog.getByText("This engineer is away · Leave").waitFor();
	await dialog.getByLabel("Date").fill("2027-06-09");
	await dialog.getByText("This engineer is away · Leave").waitFor({ state: "hidden" });
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await app.go("/workforce/settings");
	await button("New project").click();
	await dialog.getByLabel("Name", { exact: true }).fill("Annual training");
	await app.submit(dialog.getByRole("button", { name: "Save", exact: true }));
	await page.getByText("Annual training").waitFor();
	await app.signIn(users.engineer);
	await app.go("/workforce/my?day=2027-06-08");
	await row.getByText("Cover arranged").waitFor();
	expect(await fitsWidth(page)).toBe(true);
});
