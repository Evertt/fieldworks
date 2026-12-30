/**
 * The office's service worker, which shows what the server answered before while it asks again: an
 * answer the server refuses by now goes away, from the page and from what the worker keeps. What
 * counts as a refusal is `src/tests/unit/service-worker/answers.spec.ts`'s.
 */
import { afterAll, expect, onTestFailed, test } from "vite-plus/test";

import { organizations, quiet, rows, useApp, users } from "./app.ts";

const { north } = organizations;
const app = useApp({ serviceWorkers: "allow" });

const setRole = (role: string) =>
	rows(
		`update member set role = ? where organization_id = ?
		 and user_id = (select id from user where email = ?)`,
		[role, north.id, users.admin],
	);
afterAll(() => setRole("owner"));

/** The kept answers to `query`; with `age`, as if they came in that long ago (ms). */
const kept = (query: string, age?: number) =>
	app.page.evaluate(
		async ([query, age]) => {
			let count = 0;
			for (const name of await caches.keys()) {
				const cache = await caches.open(name);
				for (const request of await cache.keys()) {
					if (!request.url.includes(`/${query}`)) continue;
					count++;
					if (age === undefined) continue;
					const answer = (await cache.match(request))!;
					const headers = new Headers(answer.headers);
					headers.set("x-swr-stored-at", String(Date.now() - age));
					await cache.put(request, new Response(await answer.text(), { headers }));
				}
			}
			return count;
		},
		[query, age] as const,
	);

test("a page seen before isn't shown any longer once the server refuses it", async () => {
	const { page } = app;
	const members = page.locator("tr[data-member]");
	// Below the test's own limit, so a step that never comes is named.
	page.setDefaultTimeout(8_000);
	const answers: string[] = [];
	const started = Date.now();
	page.context().on("response", async (response) => {
		const { pathname } = new URL(response.url());
		if (!pathname.startsWith("/_app/remote/") || response.request().method() !== "GET") return;
		if (response.headers()["content-type"]?.startsWith("text/event-stream")) return;
		const from = response.request().serviceWorker() ? "worker" : "page";
		const body = await response.text().catch(() => "");
		const refused = /"status":40[134]/.test(body) ? " refused" : "";
		answers.push(`${Date.now() - started} ms ${from} ${pathname.split("/").at(-1)}${refused}`);
	});
	onTestFailed(async () => {
		const shown = await page.locator("body").innerText();
		console.error(`At ${page.url()}, which shows:\n${shown}\nThe answers:\n${answers.join("\n")}`);
	});
	await app.go("/settings");
	await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
	await page.getByRole("link", { name: "Manage members" }).click();
	await members.first().waitFor();
	await quiet(page);
	expect(await kept("getMembers")).toBe(1);
	await page.goBack();
	await page.waitForURL((url) => url.pathname === "/settings");
	await quiet(page);

	// No longer a manager, by a change no open tab hears of. The answer is old enough to ask again.
	await app.expectingErrors(async () => {
		await setRole("member");
		await kept("getMembers", 60_000);
		answers.push("No longer a manager");
		await page.getByRole("link", { name: "Manage members" }).click();
		// The page's own refusal, not a part's on the settings page.
		await page.getByText("No access", { exact: true }).waitFor();
	});
	expect(await members.count()).toBe(0);
	expect(await kept("getMembers")).toBe(0);
});
