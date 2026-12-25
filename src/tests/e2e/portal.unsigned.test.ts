import { expect, test } from "vite-plus/test";

import { mobileViewport, organizations, rows, useApp, users } from "./app.ts";

const app = useApp({ user: users.engineer, viewport: mobileViewport });

test("a job is completed without the customer's signature, and its work order opens as a PDF", async () => {
	const { page } = app;
	const [job] = await rows<{ id: number; number: string }>(
		`select o.id, o.number from "order" o join engineer e on e.id = o.engineer_id
		 join user u on u.id = e.user_id where o.organization_id = ? and u.email = ?
		 and o.status = 'scheduled' and o.type not in ('inspection', 'maintenance') order by o.id limit 1`,
		[organizations.north.id, users.engineer],
	);
	await rows(`update "order" set status = 'in_progress' where id = ?`, [job.id]);
	await app.go(`/my/${job.number}`);
	const sign = async (label: string) => {
		const pad = page.getByLabel(label, { exact: true });
		await pad.scrollIntoViewIfNeeded();
		const box = (await pad.boundingBox())!;
		await page.mouse.move(box.x + 20, box.y + 40);
		await page.mouse.down();
		for (let i = 1; i <= 10; i++)
			await page.mouse.move(box.x + 20 + i * 20, box.y + (i % 2 ? 20 : 70));
		await page.mouse.up();
	};
	// A signature that was hidden is gone: the pad comes back empty, and nothing is sent.
	const cannot = page.getByLabel("The customer can't sign");
	const customers = page.locator('[data-signature="customer"] input[type="hidden"]');
	await sign("Signature");
	await expect.poll(() => customers.inputValue()).toMatch(/^data:image/);
	await cannot.check();
	await cannot.uncheck();
	expect(await customers.inputValue()).toBe("");
	await cannot.check();
	expect(await page.getByLabel("Signed by").count()).toBe(0);
	await page.getByLabel("Why not?").fill("Nobody was there");
	await sign("Engineer's signature");
	await page.getByRole("button", { name: "Complete job" }).click();
	await app.toast("Job completed");
	const [signoff] = await rows(
		`select signer_name, signature, unsigned_reason from order_signoff where order_id = ?`,
		[job.id],
	);
	expect(signoff).toEqual({
		signer_name: null,
		signature: null,
		unsigned_reason: "Nobody was there",
	});
	const href = await page.getByRole("link", { name: "Work order (PDF)" }).getAttribute("href");
	const response = await page.request.get(new URL(href!, page.url()).href);
	expect(response.headers()["content-type"]).toBe("application/pdf");
	expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
});
