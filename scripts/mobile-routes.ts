/**
 * The routes of the mobile app (`src-tauri/`, docs/agents/mobile.md): a folder of links to those of
 * `src/routes` it bundles, plus its own (`src/mobile/routes`), which `vite.config.ts` gives
 * SvelteKit as `files.routes` in a mobile build. Vite follows a link to the file itself, so relative
 * imports work and the remote functions keep the ids the server knows them by (a hash of the path).
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import type { Plugin } from "vite-plus";

import { APP_API } from "../src/lib/mobile-app.ts";

/**
 * What the app bundles of `src/routes`: the root layout, signing in, both portals, the planner's pages
 * and the office's. Those are linked one by one: the app starts at `/` itself, so the dashboard, which
 * is there on the web, is at `/dashboard` (`dashboardHref` in `src/routes/office/office-nav.ts`).
 */
const bundled = ["+layout.svelte", "+error.svelte", "login", "password", "account", "(mobile)"];

/** Writes the folder anew and answers its path, relative to `root`. */
export function linkMobileRoutes(root: string) {
	const target = ".svelte-kit/mobile-routes";
	rmSync(join(root, target), { recursive: true, force: true });
	mkdirSync(join(root, target), { recursive: true });
	const link = (from: string, name: string) =>
		symlinkSync(join(root, from, name), join(root, target, name));
	for (const name of bundled) link("src/routes", name);
	mkdirSync(join(root, target, "(app)"));
	for (const name of readdirSync(join(root, "src/routes/(app)"))) {
		symlinkSync(
			join(root, "src/routes/(app)", name),
			join(root, target, "(app)", name === "(dashboard)" ? "dashboard" : name),
		);
	}
	for (const name of readdirSync(join(root, "src/mobile/routes"))) link("src/mobile/routes", name);
	return target;
}

/**
 * The server the app calls, checked: an origin (`https://fieldworks.example.com`), over https unless
 * it's this machine's.
 */
export function mobileBackend(value: string | undefined) {
	const url = value && URL.canParse(value) ? new URL(value) : undefined;
	if (!url || url.origin !== value) {
		throw new Error(
			`The app's server is ${JSON.stringify(value)}: expected an origin, as in https://fieldworks.example.com.`,
		);
	}
	const isLocal = ["localhost", "127.0.0.1", "10.0.2.2"].includes(url.hostname);
	if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
		throw new Error(`The app would send its session unencrypted to ${value}: use https.`);
	}
	return url.origin;
}

/**
 * The remote functions installed apps call (`<file>#<name>`). A build adds those it uses and takes
 * none away: older apps still call them, until the server refuses those (`OLDEST_APP_API`).
 * `mobile-remotes.spec.ts` fails when one is gone from its file.
 */
export const mobileRemotes = "src/mobile/remotes.json";

function addRemotes(root: string, used: string[]) {
	const file = join(root, mobileRemotes);
	const known = JSON.parse(readFileSync(file, "utf8")) as string[];
	const all = [...new Set([...known, ...used])].toSorted();
	if (all.length > known.length) writeFileSync(file, `${JSON.stringify(all, null, "\t")}\n`);
}

/**
 * Writes that origin (`backend.txt`) and the app's number (`app-api.txt`, `APP_API`) into the bundle,
 * which `src-tauri/build.rs` compiles into the native side: so the two can't differ.
 */
export const mobileBackendPlugin = (backend: string): Plugin => ({
	name: "fieldworks:mobile-backend",
	generateBundle(_options, bundle) {
		if (this.environment.name === "client") {
			this.emitFile({ type: "asset", fileName: "backend.txt", source: backend });
			this.emitFile({ type: "asset", fileName: "app-api.txt", source: String(APP_API) });
			const { root } = this.environment.config;
			const modules = Object.values(bundle).flatMap((chunk) =>
				chunk.type === "chunk" ? Object.entries(chunk.modules) : [],
			);
			addRemotes(
				root,
				modules
					.filter(([id]) => id.endsWith(".remote.ts"))
					.flatMap(([id, { renderedExports }]) =>
						renderedExports.map((name) => `${relative(root, id)}#${name}`),
					),
			);
		}
	},
});
