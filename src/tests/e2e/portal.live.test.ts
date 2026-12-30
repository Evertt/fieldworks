import type { Page } from "playwright";
import { expect, test } from "vite-plus/test";

import {
	baseURL,
	fixture,
	hydrated,
	isRemote,
	mobileViewport,
	organizations,
	rows,
	useApp,
	users,
} from "./app.ts";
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
		await page.locator('[data-app-bar] [data-back="before"]').click();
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

test("work performed stays a draft until acknowledged, then changes what both people sign", async () => {
	const { page } = app;
	const job = await signingJob("LIVE-108");
	await fixture(
		`insert into order_site(organization_id,order_id,customer_id,site_id)
		select o.organization_id,o.id,o.customer_id,s.id from "order" o join customer_site s on s.customer_id=o.customer_id where o.id=? limit 1`,
		[job.id],
	);
	await app.go(`/my/${job.number}`);
	const field = page.getByLabel("Work performed", { exact: true });
	const marks = await signBoth(page);
	expect(await page.getByText("Tell us what you did").count()).toBe(0);
	const signed = await marks();
	const guard = page.locator("#complete [data-visit-edit]");
	const first = "Adjusted the gate.";
	const final = "Adjusted the gate and checked the rollers.";
	await field.fill(first);
	await page.getByRole("button", { name: "Create report" }).click();
	await page.locator("[data-service-preview]").filter({ hasText: first }).waitFor();
	expect(await field.inputValue()).toBe(first);
	await page.getByRole("button", { name: "Apply", exact: true }).click();
	await expect.poll(() => field.inputValue()).toContain("Work done\n" + first);
	await field.fill(first);
	await guard.getByText("Unsaved changes · Work performed").waitFor();
	expect(await marks()).toEqual(signed);
	await page.route(
		(url) => isRemote(url.href, "saveWorkPerformed"),
		async (route) => {
			await field.fill(final);
			await route.continue();
		},
		{ times: 1 },
	);
	await guard.getByRole("button", { name: "Save and continue" }).click();
	await app.toast("Work performed saved");
	expect(await field.inputValue()).toBe(final);
	await page.locator("#complete [data-work-performed]").getByText(first).waitFor();
	await expect.poll(marks).toEqual(["", ""]);
	await page.getByRole("button", { name: "Save work performed" }).click();
	await guard.waitFor({ state: "detached" });
	await app.go(`/my/${job.number}`);
	expect(await field.inputValue()).toBe(final);
	const review = page.locator("#complete [data-work-performed]");
	await review.getByText(final).waitFor();
	const check = await signBoth(page);
	const second = await check();
	await page.getByLabel("Add a note").fill("Private reminder");
	await page.getByRole("button", { name: "Add note" }).click();
	await app.toast("Note added");
	expect(await check()).toEqual(second);
	await page.getByRole("button", { name: "Complete job" }).click();
	await app.toast("Job completed");
	await field.waitFor({ state: "detached" });
	expect(await rows("select text from order_work where order_id=?", [job.id])).toEqual([
		{ text: final },
	]);
	expect(
		await rows(
			"select count(*) as changes from activity where subject_type='order' and action='work_reported' and subject_id=?",
			[String(job.id)],
		),
	).toEqual([{ changes: 2 }]);
	for (const [actor, path] of [
		[users.admin, "/orders/"],
		[users.northCustomer, "/portal/orders/"],
	] as const) {
		const { page: reader } = await signedInPage(app, actor);
		try {
			await reader.goto(baseURL + path + job.number);
			await hydrated(reader);
			await reader.locator("[data-work-performed]").getByText(final).waitFor();
			expect(await reader.getByText(final, { exact: true }).count()).toBe(1);
			if (actor === users.admin)
				await reader.locator("[data-work-check] [data-work-performed]").waitFor();
			else expect(await reader.getByText("Private reminder").count()).toBe(0);
		} finally {
			await reader.context().close();
		}
	}
});

test("a missed live update refreshes the report on refusal without losing the draft", async () => {
	const { page } = app;
	const job = await signingJob("LIVE-109");
	await app.go(`/my/${job.number}`);
	const field = page.getByLabel("Work performed", { exact: true });
	const finish = page.getByRole("button", { name: "Complete job" });
	const save = page.getByRole("button", { name: "Save work performed" });
	const review = page.locator("#complete [data-work-performed]");
	await field.fill("Checked rollers.");
	expect(await finish.isEnabled()).toBe(false);
	// A colleague's saved report, with no feed event reaching this tab.
	const logReport = () =>
		fixture(
			"insert into activity(organization_id,user_name,action,subject_type,subject_id,subject_label) values(?,'','work_reported','order',?,?)",
			[north.id, String(job.id), job.number],
		);
	await fixture(
		"insert into order_work(organization_id,order_id,text) values(?,?,'Adjusted gate.')",
		[north.id, job.id],
	);
	await logReport();
	await page.route(
		(url) => isRemote(url.href, "checkCompletion"),
		(route) => route.abort("failed"),
		{ times: 1 },
	);
	await app.expectingErrors(async () => {
		await save.click();
		await page.getByText(/The saved report has changed/).waitFor();
	});
	expect(await field.inputValue()).toBe("Checked rollers.");
	await page.locator("#visit-work").getByRole("button", { name: "Check saved work" }).click();
	await page.getByText("Latest saved text").waitFor();
	expect(await field.inputValue()).toBe("Checked rollers.");
	await review.getByText("Adjusted gate.").waitFor();
	await page.getByRole("button", { name: "Keep editing my text" }).click();
	const combined = "Adjusted gate. Checked rollers.";
	await field.fill(combined);
	await save.click();
	await app.toast("Work performed saved");
	await review.getByText(combined).waitFor();
	const marks = await signBoth(page);
	await fixture("update order_work set text='Checked lock.' where order_id=?", [job.id]);
	await logReport();
	await finish.click();
	await review.getByText("Checked lock.").waitFor();
	await expect.poll(marks).toEqual(["", ""]);
	await signBoth(page);
	await finish.click();
	await app.toast("Job completed");
});

test("checking a lost acknowledgement keeps text typed in the meantime", async () => {
	const { page } = app;
	const job = await signingJob("LIVE-110");
	await app.go(`/my/${job.number}`);
	const field = page.getByLabel("Work performed", { exact: true });
	const save = page.getByRole("button", { name: "Save work performed" });
	await field.fill("Checked rollers.");
	await page.route(
		(url) => isRemote(url.href, "saveWorkPerformed"),
		async (route) => {
			await field.fill("Checked rollers and lock.");
			await route.fetch();
			await route.abort("failed");
		},
		{ times: 1 },
	);
	await app.expectingErrors(async () => {
		await save.click();
		await page.getByText("Latest saved text").waitFor();
	});
	expect(await field.inputValue()).toBe("Checked rollers and lock.");
	await page.getByRole("button", { name: "Keep editing my text" }).click();
	await save.click();
	await app.toast("Work performed saved");
	expect(await rows("select text from order_work where order_id=?", [job.id])).toEqual([
		{ text: "Checked rollers and lock." },
	]);
	expect(
		await rows(
			"select count(*) as changes from activity where subject_type='order' and action='work_reported' and subject_id=?",
			[String(job.id)],
		),
	).toEqual([{ changes: 2 }]);
});

test("a completion on another device leaves unsaved work available to copy only", async () => {
	const { page } = app;
	const job = await signingJob("LIVE-111");
	await app.go("/my/" + job.number);
	const draft = "Replace this roller next week.";
	await page.getByLabel("Work performed", { exact: true }).fill(draft);
	const other = await page.context().newPage();
	try {
		await other.goto(baseURL + "/my/" + job.number);
		await hydrated(other);
		await signBoth(other);
		await other.getByRole("button", { name: "Complete job" }).click();
		await page.getByText(/Your draft was not saved/).waitFor();
		await page.getByText(draft, { exact: true }).waitFor();
		const work = page.locator("#visit-work");
		expect(await work.getByRole("button", { name: "Copy", exact: true }).isVisible()).toBe(true);
		expect(await work.getByRole("button", { name: "Save work performed" }).count()).toBe(0);
		expect(await rows("select text from order_work where order_id=?", [job.id])).toEqual([]);
		await work.getByRole("button", { name: "Discard changes" }).click();
		await page.getByText(draft, { exact: true }).waitFor({ state: "detached" });
	} finally {
		await other.close();
	}
});
