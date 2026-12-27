import { expect, test } from "vite-plus/test";

import { baseURL, isRemote, mobileViewport, fixture, rows, useApp, users } from "./app.ts";
import { signingJob } from "./portal-helpers.ts";

const app = useApp({ user: users.engineer, viewport: mobileViewport });
const result = "Replaced the cylinder and checked both stops.";

async function start(number: string) {
	const { page } = app;
	page.setDefaultTimeout(6000);
	await page.context().addCookies([{ name: "test_visit", value: "1", url: baseURL }]);
	const job = await signingJob(number);
	await app.go(`/my/${job.number}`);
	return job;
}

async function sign(label: string) {
	const { page } = app;
	const pad = page.getByLabel(label, { exact: true });
	await pad.evaluate((canvas) => canvas.scrollIntoView({ block: "center", behavior: "instant" }));
	await pad.click({ trial: true, position: { x: 20, y: 96 } });
	const box = (await pad.boundingBox())!;
	await page.mouse.move(box.x + 20, box.y + 96);
	await page.mouse.down();
	for (let i = 1; i <= 10; i++)
		await page.mouse.move(box.x + 20 + i * 20, box.y + (i % 2 ? 71 : 121));
	await page.mouse.up();
	await page.locator("[data-confirm-signature]").click();
}

const engineer = () => app.page.locator("[data-visit-review]");
const customer = () => app.page.locator("[data-customer-handover]");
const check = () =>
	engineer().getByRole("button", { name: "Check saved work and continue" }).click();
async function handOver() {
	await engineer().getByLabel("Temporary handover code").fill("141592");
	await sign("Engineer's signature");
	await engineer().getByRole("button", { name: "Hand to customer" }).click();
	await customer().getByText(result, { exact: true }).waitFor();
}
async function unlock(pin = "141592") {
	await customer().getByLabel("Temporary handover code").fill(pin);
	await customer().getByRole("button", { name: "Back to engineer" }).click();
}

test("both people see the same saved work, correction requires the engineer and a lost response is safe to retry", async () => {
	const { page } = app;
	const job = await start("REVIEW-102");
	await check();
	await engineer()
		.getByText(/Describe the result in one sentence/)
		.waitFor();
	expect(await engineer().locator("canvas").count()).toBe(0);
	const sentence = engineer().getByLabel("What did you do?");
	await sentence.fill(result);
	await check();
	await engineer().getByText(result, { exact: true }).waitFor();
	await handOver();
	expect(await customer().evaluate((dialog) => dialog.matches(":modal"))).toBe(true);
	expect(await page.locator("[data-private-field]").isVisible()).toBe(false);
	expect(await customer().locator("nav,a").count()).toBe(0);
	await page.keyboard.press("Escape");
	expect(await customer().getByRole("button", { name: "Sign out" }).count()).toBe(0);
	await unlock("777777");
	await customer()
		.getByText(/code doesn't match/)
		.waitFor();
	await unlock();
	await customer().waitFor({ state: "detached" });
	expect(await sentence.inputValue()).toBe(result);
	await check();
	await handOver();
	await customer().getByLabel("Signed by").fill("Robin Customer");
	await sign("Signature");
	await page.route(
		(url) => isRemote(url.href, "completeVisit"),
		async (route) => {
			await route.fetch();
			await route.abort("failed");
		},
		{ times: 1 },
	);
	await app.expectingErrors(async () => {
		await customer().getByRole("button", { name: "Sign this work order" }).click();
		await customer().getByRole("button", { name: "Check this submission" }).waitFor();
	});
	await customer().getByRole("button", { name: "Check this submission" }).click();
	await customer().getByText("Work order confirmed").waitFor();
	await customer().getByRole("button", { name: "Back to engineer" }).click();
	await unlock();
	await customer().waitFor({ state: "detached" });
	await page.locator("[data-signed-copy]").getByText("Robin Customer").waitFor();
	await page.getByRole("link", { name: "Work order (PDF)" }).waitFor();
	expect(await rows("select signed from order_approval where order_id=?", [job.id])).toEqual([
		{ signed: 1 },
	]);
});

test("a stale handover cannot be signed and a corrected unsigned reason needs a fresh mark", async () => {
	const { page } = app;
	const job = await start("REVIEW-103");
	await engineer().getByLabel("What did you do?").fill(result);
	await check();
	await handOver();
	await fixture(`update "order" set customer_remarks='Updated advice' where id=?`, [job.id]);
	await customer().getByLabel("Signed by").fill("Robin Customer");
	await sign("Signature");
	await customer().getByRole("button", { name: "Sign this work order" }).click();
	await customer()
		.getByText(/work order has changed/)
		.waitFor();
	expect(await rows("select 1 from order_signoff where order_id=?", [job.id])).toEqual([]);
	await customer().getByRole("button", { name: "Back to engineer" }).click();
	await unlock();
	await check();
	await engineer().getByText("Updated advice").waitFor();
	await engineer().getByLabel("The customer can't sign").check();
	const reason = engineer().getByLabel("Why not?");
	await reason.fill("Nobody present");
	await sign("Engineer's signature");
	await reason.fill("Nobody with authority present");
	const finish = engineer().getByRole("button", { name: "Confirm completion" });
	expect(await finish.isDisabled()).toBe(true);
	await sign("Engineer's signature");
	await finish.click();
	await page.locator("[data-signed-copy]").getByText("Nobody with authority present").waitFor();
	expect(await rows("select signed from order_approval where order_id=?", [job.id])).toEqual([
		{ signed: 0 },
	]);
});

test("reloading during handover offers only sign-out and never restores a signature", async () => {
	const { page } = app;
	await start("REVIEW-104");
	await engineer().getByLabel("What did you do?").fill(result);
	await check();
	await handOver();
	expect(
		await customer().evaluate(
			(dialog) =>
				dialog.contains(document.activeElement) &&
				!(document.activeElement instanceof HTMLInputElement),
		),
	).toBe(true);
	await page.reload({ waitUntil: "domcontentloaded" });
	await customer().getByText("Return the phone to the engineer").waitFor();
	expect(await customer().evaluate((dialog) => dialog.matches(":modal"))).toBe(true);
	expect(await customer().locator("input,canvas,[data-visit-document]").count()).toBe(0);
	expect(await customer().getByRole("button").count()).toBe(1);
	await customer().getByRole("button", { name: "Sign out" }).click();
	await page.waitForURL(/\/login/);
	await expect
		.poll(() => page.evaluate(() => sessionStorage.getItem("fieldworks:handover")))
		.toBeNull();
});

test("reopen a signed job, approve in the customer portal and sign a second correction on the engineer’s phone", async () => {
	const { page } = app;
	await app.signIn(users.engineer);
	const { number } = await start("REVIEW-101");
	await engineer().getByLabel("What did you do?").fill(result);
	await check();
	await handOver();
	await customer().getByLabel("Signed by").fill("Robin Customer");
	await sign("Signature");
	await customer().getByRole("button", { name: "Sign this work order" }).click();
	await customer().getByText("Work order confirmed").waitFor();
	await customer().getByRole("button", { name: "Back to engineer" }).click();
	await unlock();
	await customer().waitFor({ state: "detached" });
	const card = page.locator("[data-correction]");
	async function propose(reason: string, minutes: string) {
		await app.signIn(users.planner);
		await app.go("/orders/" + number);
		await card.getByRole("button", { name: "Reopen for correction" }).click();
		await card.getByLabel("Hours", { exact: true }).fill("1");
		await card.getByLabel("Minutes", { exact: true }).fill(minutes);
		await card.getByLabel("Why is a correction needed?").fill(reason);
		await card.getByRole("button", { name: "Request a new signature" }).click();
		await card.getByText("Waiting for customer signature").waitFor();
	}
	await propose("Deducted the break", "45");
	await app.signIn(users.northCustomer);
	await app.go("/portal/orders/" + number);
	await card.getByText("Deducted the break").waitFor();
	expect(await card.locator("input").count()).toBe(0);
	await sign("Signature");
	await card.getByRole("button", { name: "Sign corrected work order" }).click();
	await page.getByText("Correction signed", { exact: true }).waitFor();
	const history = page.locator("[data-version-history]");
	await history.locator("summary").first().click();
	await history
		.getByText(/Robin Customer/)
		.first()
		.click();
	expect(await history.locator("[data-signed-copy] img").count()).toBe(2);
	await propose("Adjusted to actual arrival time", "30");
	await app.signIn(users.engineer);
	await page
		.locator("[data-open-corrections]")
		.getByRole("link", { name: new RegExp(number) })
		.click();
	await card.getByLabel("Temporary handover code").fill("141592");
	await card.getByRole("button", { name: "Hand to customer" }).click();
	await customer().getByText("Adjusted to actual arrival time").waitFor();
	expect(await page.locator("[data-private-field]").isVisible()).toBe(false);
	expect(await customer().getByText("Robin Customer").count()).toBe(0);
	await customer().getByLabel("Signed by").fill("On site");
	await sign("Signature");
	await customer().getByRole("button", { name: "Sign corrected work order" }).click();
	await customer().getByText("Work order confirmed").waitFor();
	await customer().getByRole("button", { name: "Back to engineer" }).click();
	await unlock();
	await customer().waitFor({ state: "detached" });
	await history.waitFor();
	expect(await history.locator("details").count()).toBe(2);
	expect(
		await rows(
			`select o.labor_hours,count(*) as copies from "order" o join order_approval a on a.order_id=o.id where o.number=? group by o.id`,
			[number],
		),
	).toEqual([{ labor_hours: 1.5, copies: 3 }]);
}, 60000);
