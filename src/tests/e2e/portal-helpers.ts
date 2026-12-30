import type { Locator, Page } from "playwright";
import { expect, onTestFinished } from "vite-plus/test";

import {
	type App,
	baseURL,
	fixture,
	homeOf,
	hydrated,
	newContext,
	organizations,
	quiet,
	signInContext,
	users,
} from "./app.ts";

/** Draws a squiggle on a signature pad, as a finger would. */
export async function sign(pad: Locator) {
	await pad.scrollIntoViewIfNeeded();
	const box = (await pad.boundingBox())!;
	await pad.page().mouse.move(box.x + 20, box.y + box.height / 2);
	await pad.page().mouse.down();
	for (let i = 1; i <= 10; i++) {
		await pad.page().mouse.move(box.x + 20 + i * 20, box.y + box.height / 2 + (i % 2 ? -25 : 25));
	}
	await pad.page().mouse.up();
}

/** Inspect what would actually be submitted, including after the page refreshes. */
export async function signBoth(page: Page) {
	await page.getByLabel("Signed by").fill("Robin Customer");
	await sign(page.getByLabel("Signature", { exact: true }));
	await sign(page.getByLabel("Engineer's signature"));
	const marks = () =>
		page
			.locator('[data-signature] input[type="hidden"]')
			.evaluateAll((inputs: HTMLInputElement[]) => inputs.map((input) => input.value));
	await expect
		.poll(marks)
		.toEqual([expect.stringMatching(/^data:image/), expect.stringMatching(/^data:image/)]);
	return marks;
}

/** Signing tests need a job without a checklist for a known portal contact.
 * The engineer's scheduled jobs belong to the day and start-job tests on this worker. */
export async function signingJob(number: string) {
	const [job] = await fixture<{ id: number; number: string }>(
		`insert into "order"(organization_id,customer_id,number,description,type,priority,status,engineer_id,labor_hours)
		 select p.organization_id,p.customer_id,?,'Dock gate','repair','normal','in_progress',e.id,2
		 from portal_contact p join engineer e on e.organization_id=p.organization_id join user u on e.user_id=u.id
		 where p.organization_id=? and p.email=? and u.email=?
		 returning id,number`,
		[number, organizations.north.id, users.northCustomer, users.engineer],
	);
	onTestFinished(async () => {
		await fixture('delete from "order" where organization_id=? and id=?', [
			organizations.north.id,
			job.id,
		]);
	});
	return job;
}

/**
 * Opens the menu in the engineer portal's or the planner's app bar (`header-menu.svelte`: the language, theme and mode,
 * "Report a problem", "View as" and signing out), answering it.
 */
export async function openFieldMenu(page: Page) {
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	const menu = page.getByRole("menu");
	await menu.waitFor();
	return menu;
}

/** Whether the page is the customer portal's (both portals are in the phone frame). */
export const inCustomerPortal = async (page: Page) =>
	(await page.locator("[data-customer-portal]").count()) > 0;

/** Opens the customer portal's More tab (the modules' pages, View as, signing out). */
export async function openMoreTab(page: Page) {
	if (new URL(page.url()).pathname !== "/portal/more") {
		await page
			.getByRole("navigation", { name: "Customer portal" })
			.getByRole("link", { name: "More" })
			.click();
		await page.waitForURL((url) => url.pathname === "/portal/more");
	}
	await page.locator("[data-more-account]").waitFor();
}

/**
 * Signs out of a portal, back to the login page: of the engineer portal from its app bar's menu, of
 * the customer portal from its More tab.
 */
export async function signOutOfPortal(page: Page) {
	if (await inCustomerPortal(page)) {
		await openMoreTab(page);
		await page.getByRole("button", { name: "Sign out" }).click();
	} else {
		const menu = await openFieldMenu(page);
		await menu.getByRole("menuitem", { name: "Sign out" }).click();
	}
	await page.waitForURL((url) => url.pathname === "/login");
}

/**
 * A page in a browser context of its own, signed in as `email`, with the URLs of the remote
 * functions it called on the way. Close its context when done.
 *
 * Signed in without the form (`signInContext`), but on the way the login form takes: from the
 * login page to their home in the app, client-side, so the home's queries are remote function
 * calls (a page the server renders answers them itself).
 */
export async function signedInPage(app: App, email: string) {
	const browser = app.page.context().browser()!;
	const context = await newContext(browser, { viewport: { width: 1440, height: 1000 } });
	const page = await context.newPage();
	const requests: string[] = [];
	page.on("request", (request) => {
		if (request.url().includes("/_app/remote")) requests.push(request.url());
	});
	const [home] = await Promise.all([
		homeOf(email),
		page.goto(`${baseURL}/login`).then(() => hydrated(page)),
	]);
	await signInContext(context, email);
	// A link the app's router follows, as it follows the form's redirect. The router starts
	// listening only after the page is hydrated (SvelteKit's `start()`): until it takes the click
	// (it prevents the browser's own navigation), the click is called off and tried again.
	const followed = await page.evaluate(async (href) => {
		for (let attempt = 0; attempt < 100; attempt++) {
			const link = document.createElement("a");
			link.href = href;
			document.body.append(link);
			let routed = false;
			const check = (event: MouseEvent) => {
				routed = event.defaultPrevented;
				if (!routed) event.preventDefault();
			};
			window.addEventListener("click", check, { once: true });
			link.click();
			link.remove();
			if (routed) return true;
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		return false;
	}, home);
	if (!followed) throw new Error(`The app's router didn't follow a link to ${home}.`);
	await page.waitForURL((url) => url.pathname === home);
	await quiet(page);
	return { page, requests };
}
