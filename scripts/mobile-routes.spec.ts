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
		expect(() => mobileBackend(value)).toThrow("MOBILE_BACKEND");
	}
	expect(() => mobileBackend("http://fieldworks.example.com")).toThrow("https");
});

test("links both portals, signing in and the app's own routes, and no others", () => {
	const root = mkdtempSync(join(tmpdir(), "mobile-routes-"));
	try {
		for (const folder of [
			"account",
			"login",
			"password",
			"(field)",
			"(app)",
			"(customer)",
			"(planner)",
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
				"(customer)",
				"(field)",
				"(planner)",
				"+error.svelte",
				"+layout.svelte",
				"account",
				"login",
				"password",
				"q",
			].sort(),
		);
		expect(readdirSync(target).every((name) => existsSync(join(target, name)))).toBe(true);
	} finally {
		rmSync(root, { recursive: true });
	}
});
