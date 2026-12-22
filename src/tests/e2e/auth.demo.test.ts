/**
 * The login page's one-click demo sign-in (`src/routes/demo.remote.ts`; the user menus' "View as"
 * is `auth.view-as.test.ts`'s): on the lanes' servers, which have `DEMO_SIGN_IN=true`, and on one
 * of this file's own without it.
 */
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import { demoOrganizations } from "#lib/server/db/demo.ts";

import { baseURL, rows, useApp } from "./app.ts";
import { startServer } from "./global-setup.ts";
import { lane } from "./lane.ts";
import { signOutOfPortal } from "./portal-helpers.ts";

const app = useApp({ user: null });

const { salvo, shltr, amex } = demoOrganizations;
const demoRoles = ["planner", "engineer", "customer", "energy", "transport"];

/** The demo form's action (`?/remote=<id>`), the same on every server of the build. */
let action: string;
/** The name its buttons post the role as (`role/<id>`: SvelteKit binds a field to its form). */
let roleField: string;

/**
 * Posts to the demo form without JavaScript, as a browser would, or as someone tampering: `role`
 * as the buttons post it (none: left out), and `unbound` fields under names of their own.
 */
const post = (origin: string, role?: string, unbound: Record<string, string> = {}) =>
	fetch(new URL(`/login${action}`, origin), {
		method: "POST",
		// A browser's `accept`: with fetch's `*/*`, SvelteKit takes it for a JSON action request.
		headers: { origin, accept: "text/html", "accept-language": "en" },
		body: new URLSearchParams({ ...(role === undefined ? {} : { [roleField]: role }), ...unbound }),
		redirect: "manual",
	});

/** Whether a response signs someone in: it sets better-auth's session cookie. */
const signsIn = (response: Response) =>
	response.headers.getSetCookie().some((cookie) => cookie.includes("session_token="));

/** The organization of the user's latest session, and how many sessions they have. */
async function sessions(email: string) {
	const found = await rows<{ organization: string | null }>(
		`select s.active_organization_id as organization from session s
		 join user u on u.id = s.user_id where u.email = ? order by s.created_at desc`,
		[email],
	);
	return { latest: found[0]?.organization, count: found.length };
}

// Read the actual form independently of the button and account assertions below.
beforeAll(async () => {
	await app.go("/login");
	const { page } = app;
	const planner = page.getByRole("button", { name: "Planner", exact: true });
	action = (await page.locator("form").filter({ has: planner }).getAttribute("action"))!;
	roleField = (await planner.getAttribute("name"))!;
	expect(action).toMatch(/^\?\/remote=/);
	expect(roleField).toMatch(/^role\//);
});

describe("with DEMO_SIGN_IN", () => {
	test("the login page has the demo's buttons under its form", async () => {
		const { page } = app;
		expect(await page.getByText("Log in as:").isVisible()).toBe(true);
		const demo = page.locator("form").filter({ hasText: "Log in as:" });
		const buttons = demo.getByRole("button");
		expect((await buttons.allInnerTexts()).map((name) => name.trim())).toEqual([
			"Planner",
			"Engineer",
			"Customer",
			"Energy (SHLTR)",
			"Transport (AMEX)",
		]);
		expect(
			await buttons.evaluateAll((items) => items.map((item) => item.getAttribute("value"))),
		).toEqual(demoRoles);
		expect(await page.getByText("Today's demo:", { exact: false }).isVisible()).toBe(true);
	});

	test("Planner signs in as Salvo Connect's planner, on the office dashboard", async () => {
		const { page } = app;
		const before = await sessions("planner@salvo.example");
		await page.getByRole("button", { name: "Planner", exact: true }).click();
		await page.waitForURL((url) => url.pathname === "/");
		await app.go("/");
		expect(await page.locator('[data-slot="sidebar-footer"]').innerText()).toContain(
			"Lotte Janssen",
		);
		expect(await page.locator('[data-sidebar="header"]').innerText()).toContain(salvo.name);
		expect(await sessions("planner@salvo.example")).toEqual({
			latest: salvo.id,
			count: before.count + 1,
		});
	});

	test("its session signs out as any other", async () => {
		const { page } = app;
		await page.locator('[data-slot="sidebar-footer"] button').first().click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();
		await page.waitForURL((url) => url.pathname === "/login");
		await app.go("/orders");
		expect(app.path()).toBe("/login");
	});

	test("Engineer signs in as Martijn, in Salvo Connect's engineer portal", async () => {
		const { page } = app;
		await page.getByRole("button", { name: "Engineer", exact: true }).click();
		await page.waitForURL((url) => url.pathname === "/my");
		await app.go("/my");
		const header = await page.locator("header").first().innerText();
		expect(header).toContain("Martijn Vos");
		expect(header).toContain(salvo.name);
		expect((await sessions("engineer@salvo.example")).latest).toBe(salvo.id);

		await signOutOfPortal(app.page);
		await app.go("/my");
		expect(app.path()).toBe("/login");
	});

	test("Customer signs in as Distributiecentrum Lelystad's contact, in Salvo Connect's customer portal", async () => {
		const { page } = app;
		await app.go("/login");
		await page.getByRole("button", { name: "Customer", exact: true }).click();
		await page.waitForURL((url) => url.pathname === "/portal");
		// Who's signed in, for which customer, at whose portal: on its More tab.
		await app.go("/portal/more");
		const account = await page.locator("[data-more-account]").innerText();
		expect(account).toContain("Distributiecentrum Lelystad");
		expect(account).toContain("Esther Kramer");
		expect(account).toContain(salvo.name);
		expect((await sessions("facilitair@dclelystad.example")).latest).toBe(salvo.id);

		await signOutOfPortal(app.page);
		await app.go("/portal");
		expect(app.path()).toBe("/login");
	});

	test.each([
		["Energy (SHLTR)", "Marloes Hendriks", "owner@shltr.example", shltr],
		["Transport (AMEX)", "Jaap Wisse", "planner@amex.example", amex],
	] as const)("%s signs in to its own office", async (label, name, email, organization) => {
		const { page } = app;
		await app.go("/login");
		const before = await sessions(email);
		await page.getByRole("button", { name: label, exact: true }).click();
		await page.waitForURL((url) => url.pathname === "/");
		await app.go("/");
		expect(await page.locator('[data-slot="sidebar-footer"]').innerText()).toContain(name);
		expect(await page.locator('[data-sidebar="header"]').innerText()).toContain(organization.name);
		expect(await sessions(email)).toEqual({ latest: organization.id, count: before.count + 1 });
		await page.locator('[data-slot="sidebar-footer"] button').first().click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();
		await page.waitForURL((url) => url.pathname === "/login");
	});

	test("works without JavaScript, as a plain form post", async () => {
		const response = await post(baseURL, "engineer");
		expect(response.status).toBe(303);
		expect(response.headers.get("location")).toBe("/my");
		expect(signsIn(response)).toBe(true);
	});

	test("anything but a demo role is refused, and signs no one in", async () => {
		const before = await rows("select id from session order by id");
		for (const role of [
			"headOffice",
			"owner",
			"admin",
			"Admin",
			"Planner",
			"member",
			"owner@shltr.example",
			"admin@fieldworks.example",
			"org-shltr",
			"__proto__",
			"constructor",
			"",
			undefined,
		]) {
			const response = await post(baseURL, role);
			expect(response.status, String(role)).toBe(400);
			expect(signsIn(response), String(role)).toBe(false);
		}
		// Fields the form hasn't (an email, a user id): SvelteKit refuses them before the handler.
		for (const unbound of [{ email: "admin@fieldworks.example" }, { userId: "anything" }] as Record<
			string,
			string
		>[]) {
			const response = await post(baseURL, "planner", unbound);
			expect(response.ok, JSON.stringify(unbound)).toBe(false);
			expect(response.status, JSON.stringify(unbound)).not.toBe(303);
			expect(signsIn(response), JSON.stringify(unbound)).toBe(false);
		}
		expect(await rows("select id from session order by id")).toEqual(before);
	});

	test("an email posted with the role is ignored: the role's own account signs in", async () => {
		const other = await sessions("admin@fieldworks.example");
		const planner = await sessions("planner@salvo.example");
		const email = roleField.replace(/^role/, "email");
		const response = await post(baseURL, "planner", { [email]: "admin@fieldworks.example" });
		expect(response.status).toBe(303);
		expect(await sessions("admin@fieldworks.example")).toEqual(other);
		expect(await sessions("planner@salvo.example")).toEqual({
			latest: salvo.id,
			count: planner.count + 1,
		});
	});

	test("a post from another site is refused", async () => {
		const before = await rows("select id from session order by id");
		const response = await fetch(new URL(`/login${action}`, baseURL), {
			method: "POST",
			headers: { origin: "https://evil.example", accept: "text/html" },
			body: new URLSearchParams({ [roleField]: "planner" }),
			redirect: "manual",
		});
		expect(response.status).toBe(403);
		expect(await rows("select id from session order by id")).toEqual(before);
		expect(signsIn(response)).toBe(false);
	});
});

describe("without DEMO_SIGN_IN", () => {
	let server: Awaited<ReturnType<typeof startServer>>;

	beforeAll(async () => {
		// The lane's database (only read: nothing here signs in) and a mail outbox of its own.
		server = await startServer(lane.databaseURL, `${lane.outbox}.no-demo`, {
			DEMO_SIGN_IN: "false",
		});
	}, 90_000);

	afterAll(async () => {
		await server?.stop();
	});

	test("the login page has no demo buttons", async () => {
		const html = await (
			await fetch(new URL("/login", server.baseURL), { headers: { "accept-language": "en" } })
		).text();
		expect(html).toContain("Sign in");
		expect(html).not.toContain("Log in as:");
		expect(html).not.toContain(">Engineer<");
	});

	test("the demo form is a 404, whatever is posted", async () => {
		const before = await rows("select id from session order by id");
		for (const role of [...demoRoles, "headOffice", "admin", "owner", "", undefined]) {
			const response = await post(server.baseURL, role);
			expect(response.status, String(role)).toBe(404);
			expect(signsIn(response), String(role)).toBe(false);
		}
		// An unbound field is refused by SvelteKit before the handler, as on any server.
		const unbound = await post(server.baseURL, "planner", { email: "owner@shltr.example" });
		expect(unbound.ok).toBe(false);
		expect(signsIn(unbound)).toBe(false);
		expect(await rows("select id from session order by id")).toEqual(before);
	});
});
