import { expect, test } from "vite-plus/test";

import { baseURL, isRemote, mobileViewport, organizations, rows, useApp, users } from "./app.ts";

const app = useApp({ user: users.engineer, viewport: mobileViewport });
const result = "Replaced the cylinder and checked both stops.";

async function start() {
	const { page } = app;
	page.setDefaultTimeout(6000);
	await page.context().addCookies([{ name: "test_visit", value: "1", url: baseURL }]);
	const [job] = await rows<{ id: number; number: string }>(
		`select o.id,o.number from "order" o join engineer e on e.id=o.engineer_id
		 join user u on u.id=e.user_id where o.organization_id=? and u.email=? and o.status='scheduled'
		 and o.type not in ('maintenance','inspection') and not exists (select 1 from checklist where order_id=o.id)
		 order by o.id limit 1`,
		[organizations.north.id, users.engineer],
	);
	await rows(`update "order" set status='in_progress',labor_hours=2 where id=?`, [job.id]);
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
	const job = await start();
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
	const job = await start();
	await engineer().getByLabel("What did you do?").fill(result);
	await check();
	await handOver();
	await rows(`update "order" set customer_remarks='Updated advice' where id=?`, [job.id]);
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
	await start();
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
