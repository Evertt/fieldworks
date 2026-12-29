import { expect, test } from "vite-plus/test";

import { fixture, isRemote, mobileViewport, rows, useApp, users, value } from "./app.ts";
import { signingJob } from "./portal-helpers.ts";

// Keep this test's entire shift on one local day, including on overnight CI runs.
const now = Temporal.Now.instant();
const timeZone = ["Europe/Amsterdam", "Asia/Tokyo", "America/Los_Angeles"].find((zone) => {
	const { hour } = now.toZonedDateTimeISO(zone);
	return hour >= 7 && hour <= 21;
});
const app = useApp({ user: users.engineer, viewport: mobileViewport, timeZone });

async function started(number: string) {
	const job = await signingJob(number);
	for (const [action, minutes] of [
		["departed", 110],
		["work_started", 90],
	] as const) {
		await fixture(
			`insert into activity(organization_id,user_id,user_name,action,subject_type,subject_id,subject_label,created_at)
		select o.organization_id,e.user_id,e.name,?,'order',cast(o.id as text),o.number,unixepoch()-? from "order" o join engineer e on e.id=o.engineer_id where o.id=?`,
			[action, minutes * 60, job.id],
		);
	}
	await app.go("/my/" + job.number);
	return job;
}

test("the reviewed visit needs an explicit choice on unknown kilometres and saves once", async () => {
	const job = await started("QUICK-101");
	const { page } = app;
	const save = page.getByRole("button", { name: "Save time", exact: true });
	const form = page.locator("form").filter({ has: save });
	expect(await save.count()).toBe(0);
	await page.getByRole("button", { name: "Review time and travel" }).click();
	await form.waitFor();
	expect(await save.isDisabled()).toBe(true);
	expect(await form.getByLabel("Distance there (km)").inputValue()).toBe("");
	expect(await form.getByLabel("Travel there (minutes)").inputValue()).toBe("20");
	await form.getByLabel("Break (minutes)").fill("30");
	await form.getByRole("button", { name: "Without km" }).click();
	expect(await value("select count(*) from order_time where order_id=?", [job.id])).toBe(0);
	await save.click();
	await app.toast("Time saved");
	await page.getByRole("button", { name: "Add another interval" }).waitFor();
	const work = await rows<{
		work_minutes: number;
		break_minutes: number;
		distance_to: number;
		travel_to_minutes: number;
		travel_back_minutes: number;
	}>(
		"select work_minutes,break_minutes,distance_to,travel_to_minutes,travel_back_minutes from order_time where order_id=?",
		[job.id],
	);
	expect(work).toHaveLength(1);
	expect(work[0]).toMatchObject({
		break_minutes: 30,
		distance_to: 0,
		travel_to_minutes: 20,
		travel_back_minutes: 0,
	});
	expect(Math.abs(work[0].work_minutes - 60)).toBeLessThanOrEqual(5);
	await page.getByRole("button", { name: "Add another interval" }).click();
	expect(await page.getByRole("dialog").getByLabel("Travel there (minutes)").inputValue()).toBe("");
});

test("a lost acknowledgement is checked against the saved visit without writing again", async () => {
	const job = await started("QUICK-103");
	const { page } = app;
	await page.getByRole("button", { name: "Review time and travel" }).click();
	const save = page.getByRole("button", { name: "Save time", exact: true });
	await page.locator("form").filter({ has: save }).getByLabel("Distance there (km)").fill("14");
	let submissions = 0;
	let checks = 0;
	await page.route(
		(url) => isRemote(url.href, "saveAssistedTime"),
		async (route) => {
			submissions++;
			await route.fetch();
			await route.abort("failed");
		},
	);
	await page.route(
		(url) => isRemote(url.href, "checkAssistedTime"),
		async (route) => {
			checks++;
			await route.continue();
		},
	);
	await app.expectingErrors(async () => {
		await save.click();
		await page.getByRole("button", { name: "Add another interval" }).waitFor();
	});
	expect([submissions, checks]).toEqual([1, 1]);
	expect(await rows("select distance_to from order_time where order_id=?", [job.id])).toEqual([
		{ distance_to: 14 },
	]);
});

test("the full editor keeps the reviewed break and also distinguishes blank travel from zero", async () => {
	const job = await started("QUICK-102");
	const { page } = app;
	await page.getByRole("button", { name: "Review time and travel" }).click();
	const form = page
		.locator("form")
		.filter({ has: page.getByRole("button", { name: "Save time", exact: true }) });
	await form.getByLabel("Break (minutes)").fill("15");
	await form.getByRole("button", { name: "Edit", exact: true }).click();
	const dialog = page.getByRole("dialog");
	expect(await dialog.getByLabel("Break (minutes)").inputValue()).toBe("15");
	const save = dialog.locator("button[type=submit]");
	expect(await save.isDisabled()).toBe(true);
	await dialog.getByRole("button", { name: "Without km" }).click();
	expect(await save.isEnabled()).toBe(true);
	await dialog.getByRole("button", { name: "Cancel" }).click();
	expect(await value("select count(*) from order_time where order_id=?", [job.id])).toBe(0);
});
