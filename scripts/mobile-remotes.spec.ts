import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

import { mobileRemotes } from "./mobile-routes.ts";

const root = join(import.meta.dirname, "..");

/**
 * Whether an installed app misses one shows only on phones, so it's caught here. What it doesn't
 * see: a remote function that takes other arguments, or answers in another shape.
 */
test("the server still has each remote function that installed mobile apps call", () => {
	const called = JSON.parse(readFileSync(join(root, mobileRemotes), "utf8")) as string[];
	expect(called.length).toBeGreaterThan(0);
	const missing = called.filter((remote) => {
		const [file, name] = remote.split("#");
		const path = join(root, file);
		return (
			!existsSync(path) ||
			!new RegExp(`export (?:const ${name}\\b|\\{[^}]*\\b${name}\\s*[,}])`).test(
				readFileSync(path, "utf8"),
			)
		);
	});
	expect(
		missing,
		`installed apps call these: keep them, or raise APP_API (src/lib/mobile-app.ts), and take them off ${mobileRemotes} once OLDEST_APP_API is past the apps that do`,
	).toEqual([]);
});
