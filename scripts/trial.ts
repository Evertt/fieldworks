/**
 * Runs a production build on demo data of its own, to try everything out: `pnpm trial`, then
 * http://localhost:4310. The first run makes and seeds `.trial/trial.db`; later runs go on where
 * you left it. Your own `local.db` and photos stay as they are.
 *
 * - `--fresh` throws the trial's data away and seeds it again.
 * - `--app` also builds the iPhone app for this server and opens it in the simulator that's on.
 * - `--no-build` starts what was built before.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
	options: {
		fresh: { type: "boolean", default: false },
		app: { type: "boolean", default: false },
		build: { type: "boolean", default: true },
	},
	allowNegative: true,
});

const root = join(import.meta.dirname, "..");
const folder = join(root, ".trial");
const database = join(folder, "trial.db");
const origin = "http://localhost:4310";
const env = {
	...process.env,
	DATABASE_URL: `file:${database}`,
	DATABASE_AUTH_TOKEN: "",
	PHOTOS_DIR: join(folder, "photos"),
	ORIGIN: origin,
	BETTER_AUTH_URL: origin,
	MOBILE_BACKEND: origin,
	// Its mail is only logged.
	SMTP_URL: "",
};
const run = (command: string, ...args: string[]) =>
	execFileSync(command, args, { cwd: root, stdio: "inherit", env });

if (values.fresh) rmSync(folder, { recursive: true, force: true });
const seeded = existsSync(database);
mkdirSync(folder, { recursive: true });
run("pnpm", "db:migrate");
if (!seeded) {
	try {
		run("node", "--env-file=.env", "src/lib/server/db/seed/index.ts");
	} catch (error) {
		// Half a seed would pass for a whole one next time.
		rmSync(folder, { recursive: true, force: true });
		throw error;
	}
}
if (values.app) {
	run("pnpm", "mobile:ios");
	run("xcrun", "simctl", "install", "booted", "src-tauri/gen/apple/build/arm64-sim/Fieldworks.app");
}
if (values.build) run("pnpm", "build");

const server = spawn("pnpm", ["exec", "vp", "preview", "--port", "4310", "--strictPort"], {
	cwd: root,
	stdio: "inherit",
	env,
});
server.on("exit", (code) => process.exit(code ?? 0));
if (values.app) {
	// The app asks the server who's signed in as it opens.
	while (!(await fetch(origin).catch(() => null))) await setTimeout(250);
	run("xcrun", "simctl", "launch", "booted", "nl.devign.fieldworks");
}
