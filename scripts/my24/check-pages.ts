/** Run only on a disposable, imported sample with the synthetic owner. */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { chromium } from "playwright";
import { preview } from "vite";

const root = resolve(process.argv[2] ?? ".vproof");
const file = resolve(root, "target.db");
const db = new DatabaseSync(file, { readOnly: true });
try {
	if (
		!db
			.prepare(
				"select 1 from organization o join import_record r on r.organization_id=o.id where o.slug='sample' and r.source='901/order/1'",
			)
			.get()
	)
		throw Error("Expected the imported sample");
} finally {
	db.close();
}
const password = readFileSync(0, "utf8").match(/Password:\s+(\S+)/)?.[1];
if (!password) throw Error("Pipe synthetic owner creation output to stdin");
const port = 45791;
const origin = "http://127.0.0.1:" + port;
Object.assign(process.env, {
	NODE_ENV: "production",
	ORIGIN: origin,
	BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
	DATABASE_URL: "file:" + file,
	PHOTOS_DIR: resolve(root, "photos"),
	MAIL_OUTBOX: resolve(root, "outbox"),
});
// Block server-side integrations as well as browser requests to other origins.
const request = globalThis.fetch;
globalThis.fetch = (input, init) => {
	const url = new URL(input instanceof Request ? input.url : input);
	if (url.origin !== origin) throw Error("External request disabled during sample check");
	return request(input, init);
};
const server = await preview({
	envDir: false,
	mode: "production",
	preview: { host: "127.0.0.1", port, strictPort: true },
});
try {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({
			locale: "en-US",
			timezoneId: "Europe/Amsterdam",
			serviceWorkers: "block",
		});
		await page.route("**/*", (route) =>
			new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
		);
		page.setDefaultTimeout(12000);
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.name));
		page.on("response", (response) => {
			if (response.status() >= 400)
				errors.push(response.status() + " " + new URL(response.url()).pathname);
		});
		await page.goto(origin + "/login");
		await page.locator("input[type=email]").fill("owner@example.invalid");
		await page.locator("input[type=password]").fill(password);
		await page.locator("button[type=submit]").first().click();
		await page.waitForURL((url) => url.pathname !== "/login");
		for (const [route, marker] of [
			["/orders", "JOB-"],
			["/orders/JOB-000001", "JOB-000001"],
			["/orders/statistics?year=2026", "Oefen"],
			["/customers", "LAB-"],
			["/customers/LAB-00001", "Proefbedrijf 1"],
			["/equipment", "Hefdeur"],
			["/equipment/S-1", "S-1"],
			["/schedule?week=2026-12-21", "90 orders"],
			["/materials", "PART-"],
			["/materials/PART-1", "PART-1"],
			["/purchasing", "PO-LAB-"],
			["/workforce?day=2026-12-21", "Oefen"],
			["/quotations", "Q-LAB-"],
			["/budgets", "Yearly budget"],
			["/invoices", "BILL-LAB-"],
		]) {
			const start = performance.now();
			const response = await page.goto(origin + route, { waitUntil: "domcontentloaded" });
			await page
				.locator("main")
				.first()
				.waitFor({ state: "visible" })
				.catch(() => errors.push("missing main"));

			const body = await page.locator("main").first().innerText();
			const duration = Math.round(performance.now() - start);
			const path = new URL(page.url()).pathname;
			if (
				!body.includes(marker) ||
				path !== route.split("?")[0] ||
				!response?.ok() ||
				/internal server error|something went wrong|unexpected error|not found|geen toegang/i.test(
					body,
				)
			)
				errors.push("unexpected page " + path);
			console.log(route, response?.status(), duration, errors.join(","));
			if (duration > 2000 || errors.length) process.exitCode = 1;
			errors.length = 0;
		}
	} finally {
		await browser.close();
	}
} finally {
	await server.close();
}
