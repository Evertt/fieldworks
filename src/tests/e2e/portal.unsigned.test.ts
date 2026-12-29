import { expect, test } from "vite-plus/test";

import { isRemote, mobileViewport, rows, useApp, users } from "./app.ts";
import { signingJob } from "./portal-helpers.ts";

const app = useApp({ user: users.engineer, viewport: mobileViewport });

test("a job is completed without the customer's signature, and its work order opens as a PDF", async () => {
	const { page } = app;
	page.setDefaultTimeout(5000);
	const job = await signingJob("UNSIGNED-105");
	await app.go(`/my/${job.number}`);
	const sign = async (label: string) => {
		const pad = page.getByLabel(label, { exact: true });
		await pad.evaluate((canvas) => canvas.scrollIntoView({ block: "center", behavior: "instant" }));
		await pad.click({ trial: true, position: { x: 20, y: 96 } });
		const box = (await pad.boundingBox())!;
		await page.mouse.move(box.x + 20, box.y + 96);
		await page.mouse.down();
		for (let i = 1; i <= 10; i++)
			await page.mouse.move(box.x + 20 + i * 20, box.y + (i % 2 ? 71 : 121));
		await page.mouse.up();
	};
	// A signature that was hidden is gone: the pad comes back empty, and nothing is sent.
	const cannot = page.getByLabel("The customer can't sign");
	const customers = page.locator('[data-signature="customer"] input[type="hidden"]');
	const pad = page.getByLabel("Signature", { exact: true });
	await pad.click();
	const confirm = page.locator("[data-confirm-signature]");
	expect(await confirm.count()).toBe(0);
	const box = (await pad.boundingBox())!;
	await page.mouse.move(box.x + 12, box.y + 24);
	await page.mouse.down();
	await page.mouse.move(box.x + 45, box.y + 36);
	await pad.dispatchEvent("pointercancel", { pointerId: 1 });
	await page.mouse.up();
	expect(await confirm.count()).toBe(0);
	expect(await customers.inputValue()).toBe("");
	await page.getByLabel("Signed by").fill("Robin Customer");
	await sign("Signature");
	await expect.poll(() => customers.inputValue()).toMatch(/^data:image/);
	await cannot.check();
	await cannot.uncheck();
	expect(await customers.inputValue()).toBe("");
	await cannot.check();
	expect(await page.getByLabel("Signed by").count()).toBe(0);
	await page.getByLabel("Why not?").fill("Nobody was there");
	await sign("Engineer's signature");
	// A browser cannot distinguish a dropped request from a lost response. Exercise
	// both outcomes, only allowing a new signature after checking the first one.
	let attempts = 0;
	await page.route(
		(url) => isRemote(url.href, "completeWork"),
		async (route) => {
			attempts++;
			if (attempts === 2) await route.fetch();
			await route.abort("failed");
		},
	);
	const finish = page.getByRole("button", { name: "Complete job" });
	const pdf = page.getByRole("link", { name: "Work order (PDF)" });
	await app.expectingErrors(async () => {
		const checked = page.waitForResponse((response) => isRemote(response.url(), "checkCompletion"));
		await finish.click();
		await checked;
	});
	await expect.poll(() => finish.isEnabled()).toBe(true);
	expect(attempts).toBe(1);
	expect(await rows("select 1 from order_signoff where order_id = ?", [job.id])).toEqual([]);
	expect(
		await page.locator('[data-signature="engineer"] input[type="hidden"]').inputValue(),
	).toMatch(/^data:image/);
	await app.expectingErrors(async () => {
		await finish.click();
		await pdf.waitFor({ timeout: 5000 });
	});
	expect(attempts).toBe(2);
	const [signoff] = await rows(
		`select signer_name, signature, unsigned_reason from order_signoff where order_id = ?`,
		[job.id],
	);
	expect(signoff).toEqual({
		signer_name: null,
		signature: null,
		unsigned_reason: "Nobody was there",
	});
	const href = await pdf.getAttribute("href");
	const response = await page.request.get(new URL(href!, page.url()).href);
	expect(response.headers()["content-type"]).toBe("application/pdf");
	expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
});
