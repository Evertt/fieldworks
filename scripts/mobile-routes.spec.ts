import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

import { linkMobileRoutes, mobileBackend } from "./mobile-routes.ts";

test("takes an origin over https, or this machine's", () => {
	for (const origin of ["https://fieldworks.example.com", "http://localhost:4310"]) {
		expect(mobileBackend(origin)).toBe(origin);
	}
});

test("refuses an address that isn't an origin, or that would send the session unencrypted", () => {
	for (const value of [undefined, "", "fieldworks.example.com", "https://example.com/app"]) {
		expect(() => mobileBackend(value)).toThrow("expected an origin");
	}
	expect(() => mobileBackend("http://fieldworks.example.com")).toThrow("https");
	expect(() => mobileBackend("ftp://localhost")).toThrow("https");
});

test("links the portals, the office, signing in and the app's own routes, and no others", () => {
	const root = mkdtempSync(join(tmpdir(), "mobile-routes-"));
	try {
		for (const folder of [
			"account",
			"login",
			"password",
			"(mobile)/(engineer)",
			"(app)/(dashboard)",
			"(app)/orders",
			"(mobile)/(customer)",
			"(mobile)/(planner)",
			"(ops)",
		]) {
			mkdirSync(join(root, "src/routes", folder), { recursive: true });
		}
		for (const file of ["+layout.svelte", "+error.svelte"]) {
			writeFileSync(join(root, "src/routes", file), "");
		}
		mkdirSync(join(root, "src/mobile/routes/q"), { recursive: true });

		// Twice: a build finds the links of the one before.
		linkMobileRoutes(root);
		const target = join(root, linkMobileRoutes(root));
		expect(readdirSync(target).sort()).toEqual(
			[
				"(app)",
				"(mobile)",
				"+error.svelte",
				"+layout.svelte",
				"account",
				"login",
				"password",
				"q",
			].sort(),
		);
		expect(readdirSync(join(target, "(mobile)")).sort()).toEqual([
			"(customer)",
			"(engineer)",
			"(planner)",
		]);
		// The app starts at `/` itself, where the web has the dashboard.
		expect(readdirSync(join(target, "(app)")).sort()).toEqual(["dashboard", "orders"]);
		expect(existsSync(join(target, "(app)/dashboard"))).toBe(true);
		expect(readdirSync(target).every((name) => existsSync(join(target, name)))).toBe(true);
	} finally {
		rmSync(root, { recursive: true });
	}
});
