/**
 * Runs a production build on demo data of its own, to try everything out: `pnpm trial`, then
 * http://localhost:4310. The first run makes and seeds `.trial/trial.db`; later runs go on where
 * you left it. Your own `local.db` and photos stay as they are.
 *
 * - `--brand acme` tries another brand (`scripts/brand.ts`), on data of its own (`.trial-acme/`).
 * - `--port 4311` serves it elsewhere, so two brands can run at once: each from its own checkout, as
 *   a build replaces the one before. A browser shares its cookies between ports, so sign in to the
 *   second in a private window; the apps keep their own.
 * - `--fresh` throws the trial's data away and seeds it again.
 * - `--app` also builds the iPhone app for this server and opens it in the simulator that's on.
 * - `--no-build` starts what was built before.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";

import { readBrand } from "./brand.ts";

const { values } = parseArgs({
	options: {
		brand: { type: "string", default: "fieldworks" },
		port: { type: "string", default: "4310" },
		fresh: { type: "boolean", default: false },
		app: { type: "boolean", default: false },
		build: { type: "boolean", default: true },
	},
	allowNegative: true,
});

const root = join(import.meta.dirname, "..");
const brand = readBrand(root, values.brand);
const folder = join(root, brand.id === "fieldworks" ? ".trial" : `.trial-${brand.id}`);
const database = join(folder, "trial.db");
const origin = `http://localhost:${values.port}`;
const env = {
	...process.env,
	DATABASE_URL: `file:${database}`,
	DATABASE_AUTH_TOKEN: "",
	PHOTOS_DIR: join(folder, "photos"),
	BUG_REPORTS_DIR: join(folder, "bug-reports"),
	ORIGIN: origin,
	BETTER_AUTH_URL: origin,
	BRAND: brand.id,
	// Its mail is only logged.
	SMTP_URL: "",
	MAIL_FROM: "",
};
const run = (command: string, ...args: string[]) =>
	execFileSync(command, args, { cwd: root, stdio: "inherit", env });

// Before anything is made: a build replaces the one before, so this may be another brand's.
const built = join(root, ".svelte-kit/trial-brand");
if (!values.build && (!existsSync(built) || readFileSync(built, "utf8") !== brand.id)) {
	throw new Error(`The last trial wasn't built for ${brand.name}: leave out --no-build.`);
}
if (await fetch(origin).catch(() => null)) {
	throw new Error(`Something answers at ${origin} already: stop it, or pass another --port.`);
}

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
	run("pnpm", "mobile:ios", "--brand", brand.id, "--server", origin);
	const app = `src-tauri/gen/apple/build/arm64-sim/${brand.name}.app`;
	run("xcrun", "simctl", "install", "booted", app);
}
if (values.build) {
	run("pnpm", "build");
	writeFileSync(built, brand.id);
}

const server = spawn("pnpm", ["exec", "vp", "preview", "--port", values.port, "--strictPort"], {
	cwd: root,
	stdio: "inherit",
	env,
});
server.on("exit", (code) => process.exit(code ?? 0));
if (values.app) {
	// The app asks the server who's signed in as it opens.
	while (!(await fetch(origin).catch(() => null))) await setTimeout(250);
	run("xcrun", "simctl", "launch", "booted", brand.identifier);
}
