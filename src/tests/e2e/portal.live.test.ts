import type { Page } from "playwright";
import { expect, test } from "vite-plus/test";

import { baseURL, hydrated, mobileViewport, organizations, rows, useApp, users } from "./app.ts";
import { signBoth, signedInPage, signingJob } from "./portal-helpers.ts";

const { north } = organizations;
const app = useApp({ user: users.engineer, viewport: mobileViewport });

/** The engineer the field engineer's account is linked to. */
const me = async () =>
	(
		await rows<{ id: number }>(
			`select e.id from engineer e join user u on u.id = e.user_id
			 where u.email = ? and e.organization_id = ?`,
			[users.engineer, north.id],
		)
	)[0];

/** Changes an order in the office's edit form, as a dispatcher would, and saves it. */
async function editOrder(office: Page, number: string, change: (page: Page) => Promise<void>) {
	await office.goto(`${baseURL}/orders/${number}/edit`);
	await hydrated(office);
	await change(office);
	await office.getByRole("button", { name: "Save order" }).click();
	await office.waitForURL((url) => url.pathname === `/orders/${number}`);
}

/** Marks the page, which is gone if it reloads. */
const mark = () => app.page.evaluate(() => Object.assign(window, { portalMarker: true }));
const notReloaded = () => app.page.evaluate(() => "portalMarker" in window);

test("an open portal shows what the office assigns, changes and cancels, without reloading", async () => {
	const { page } = app;
	const engineer = await me();
	// Someone else's scheduled order, which the office gives to this engineer.
	const [order] = await rows<{ number: string }>(
		`select number from "order" where organization_id = ? and status = 'scheduled'
		 and engineer_id is not null and engineer_id <> ? order by id limit 1`,
		[north.id, engineer.id],
	);
	const { number } = order;
	const card = page.locator(`a[data-order="${number}"]`);
	await app.go("/my");
	await mark();
	expect(await card.count()).toBe(0);

	const { page: office } = await signedInPage(app, users.admin);
	try {
		// Assigned to them: it shows in their list.
		await editOrder(office, number, async (form) => {
			await form.getByLabel("Engineer", { exact: true }).selectOption(String(engineer.id));
		});
		await card.first().waitFor();

		// On the order's page, a change of its description shows too.
		await card.first().click();
		await page.waitForURL((url) => url.pathname === `/my/${number}`);
		const description = `Live update check ${Date.now()}`;
		await editOrder(office, number, (form) => form.getByLabel("Description").fill(description));
		await page.getByText(description).waitFor();

		// Back on the list, its cancellation takes it off their work.
		await page.getByRole("link", { name: "My work" }).first().click();
		await page.waitForURL((url) => url.pathname === "/my");
		await card.first().waitFor();
		await editOrder(office, number, async (form) => {
			await form.getByLabel("Status").selectOption("cancelled");
		});
		// All its cards: a job of several days has one for each.
		await expect.poll(() => card.count()).toBe(0);
	} finally {
		await office.context().close();
	}
	expect(await notReloaded()).toBe(true);
});

test("live replanning preserves both signatures, a change to the work clears them", async () => {
	const { page } = app;
	const job = await signingJob("LIVE-105");
	await app.go(`/my/${job.number}`);
	const marks = await signBoth(page);
	const signed = await marks();
	const { page: office } = await signedInPage(app, users.admin);
	try {
		await editOrder(office, job.number, async (form) => {
			await form.getByLabel("Priority").selectOption("urgent");
			await form.getByLabel("Scheduled for").fill(Temporal.Now.plainDateISO().toString());
			await form.getByLabel("Time", { exact: true }).fill("13:30");
		});
		await page.getByText("Urgent", { exact: true }).first().waitFor();
		expect(await marks()).toEqual(signed);

		await editOrder(office, job.number, (form) =>
			form.getByLabel("Description").fill("Repair both dock gates"),
		);
		await page.getByText("Repair both dock gates").waitFor();
		await expect.poll(marks).toEqual(["", ""]);
		await page.getByText(/The job description or customer remarks changed/).waitFor();
		expect(await page.getByLabel("Signed by").inputValue()).toBe("Robin Customer");
	} finally {
		await office.context().close();
	}
});

test("moving travel between legs keeps signatures until the total changes", async () => {
	const { page } = app;
	const job = await signingJob("LIVE-106");
	await app.go(`/my/${job.number}`);
	const dialog = page.getByRole("dialog");
	const travel = async (there: string, back: string) => {
		await dialog.getByLabel("Travel there (minutes)").fill(there);
		await dialog.getByLabel("Travel back (minutes)").fill(back);
		await dialog.getByRole("button", { name: "Save" }).click();
		await app.toast("Time saved");
		await dialog.waitFor({ state: "hidden" });
	};
	await page.getByRole("button", { name: "Register time" }).click();
	await dialog.getByLabel("Start").fill("");
	await dialog.getByLabel("End").fill("");
	await dialog.getByRole("switch", { name: "Return trip" }).click();
	await travel("20", "20");
	const edit = page.getByRole("button", { name: /Change the time of/ });
	await edit.waitFor();
	const marks = await signBoth(page);
	const signed = await marks();
	await edit.click();
	await travel("30", "10");
	await edit.click();
	expect(await dialog.getByLabel("Travel there (minutes)").inputValue()).toBe("30");
	expect(await marks()).toEqual(signed);
	await travel("30", "15");
	await expect.poll(marks).toEqual(["", ""]);
	await page.getByText(/The recorded hours or travel changed/).waitFor();
});

test("the office renaming the signing engineer clears only their signature", async () => {
	const { page } = app;
	const job = await signingJob("LIVE-107");
	const engineer = await me();
	await app.go(`/my/${job.number}`);
	const marks = await signBoth(page);
	const [, customer] = await marks();
	const input = page.getByLabel("Your name");
	const original = await input.inputValue();
	const { page: office } = await signedInPage(app, users.admin);
	const rename = async (name: string) => {
		await office.goto(`${baseURL}/engineers/${engineer.id}/edit`);
		await hydrated(office);
		await office.getByLabel("Name", { exact: true }).fill(name);
		await office.getByRole("button", { name: "Save engineer" }).click();
		await office.waitForURL((url) => url.pathname === `/engineers/${engineer.id}`);
	};
	try {
		await rename("Rory Field");
		await expect.poll(() => input.inputValue()).toBe("Rory Field");
		await expect.poll(marks).toEqual(["", customer]);
	} finally {
		await rename(original);
		await office.context().close();
	}
});
