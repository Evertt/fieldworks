import { expect, onTestFinished, test } from "vite-plus/test";

import {
	fixture,
	fitsWidth,
	mobileViewport,
	useApp,
	users,
	value,
	organizations,
} from "#e2e/app.ts";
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
	await page.locator('a[href="#absences"]').first().click();
	await page.locator("#absences:target").waitFor();
	expect(await fitsWidth(page)).toBe(true);
});

test("an engineer corrects a declared return in Hours and restores the order figures", async () => {
	const { page } = app;
	const day = "2033-06-06";
	const [job] = await fixture<{ id: number }>(
		`insert into "order"(organization_id,customer_id,number,description,type,priority,status,engineer_id)
		select e.organization_id,c.id,'HOURS-302','Bosch','repair','normal','completed',e.id
		from engineer e join user u on e.user_id=u.id join customer c on c.organization_id=e.organization_id
		where e.organization_id=? and u.email=? limit 1 returning id`,
		[organizations.north.id, users.engineer],
	);
	onTestFinished(async () => {
		await fixture('delete from "order" where id=?', [job.id]);
	});
	const [visit] = await fixture<{ id: number }>(
		`insert into order_time(organization_id,order_id,engineer_id,worker_name,day,travel_to_minutes,distance_to,travel_back_minutes,distance_back)
		select organization_id,id,engineer_id,'Erik',?,25,18,15,9 from "order" where id=? returning id`,
		[day, job.id],
	);
	await fixture("insert into order_time_return(organization_id,entry_id) values(?,?)", [
		organizations.north.id,
		visit.id,
	]);
	await app.go("/workforce/my?day=" + day);
	const leg = page.locator(`[data-entry="${visit.id}"][data-journey="back"]`);
	const edit = leg.getByRole("button", { name: "Correct travel" });
	const dialog = page.getByRole("dialog");
	const save = () => app.submit(dialog.getByRole("button", { name: "Save", exact: true }));
	await edit.click();
	await dialog.getByLabel("Start", { exact: true }).fill("17:10");
	await dialog.getByLabel("Finish", { exact: true }).fill("17:32");
	await dialog.getByLabel("Distance (km)").fill("11");
	await save();
	await leg.getByText(/22 mins.*11 km/).waitFor();
	const row = page.locator('[data-event="leg"]').filter({ has: leg });
	await row.locator("[data-event-time]").filter({ hasText: "17:10" }).waitFor();
	await leg.getByText("Actual travel").waitFor();
	await edit.click();
	await dialog.getByRole("checkbox", { name: "Return journey not made" }).click();
	await save();
	await leg.getByText("Return journey not made").waitFor();
	await page.reload();
	await leg.getByText("Return journey not made").waitFor();
	expect(await fitsWidth(page)).toBe(true);
	await leg.getByRole("button", { name: "Use order figures" }).click();
	await app.submit(
		page.getByRole("alertdialog").getByRole("button", { name: "Use order figures" }),
	);
	await leg.getByText(/15 mins.*9 km/).waitFor();
	await leg.getByText("Estimate from the order").waitFor();
	expect(await row.locator("[data-event-time]").count()).toBe(0);
	expect(await value("select travel_back_minutes from order_time where id=?", [visit.id])).toBe(15);
});
