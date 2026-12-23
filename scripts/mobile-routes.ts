/**
 * The routes of the mobile app (`src-tauri/`, docs/agents/mobile.md): a folder of links to those of
 * `src/routes` it bundles, plus its own (`src/mobile/routes`), which `vite.config.ts` gives
 * SvelteKit as `files.routes` in a mobile build. Vite follows a link to the file itself, so relative
 * imports work and the remote functions keep the ids the server knows them by (a hash of the path).
 */
import { mkdirSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import type { Plugin } from "vite-plus";

/** What the app bundles of `src/routes`: the root layout, signing in and the engineer portal. */
const bundled = ["+layout.svelte", "+error.svelte", "login", "(field)"];

/** Writes the folder anew and answers its path, relative to `root`. */
export function linkMobileRoutes(root: string) {
	const target = ".svelte-kit/mobile-routes";
	rmSync(join(root, target), { recursive: true, force: true });
	mkdirSync(join(root, target), { recursive: true });
	const link = (from: string, name: string) =>
		symlinkSync(join(root, from, name), join(root, target, name));
	for (const name of bundled) link("src/routes", name);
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
			"Set MOBILE_BACKEND to the server's origin, e.g. https://fieldworks.example.com.",
		);
	}
	if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "10.0.2.2"].includes(url.hostname)) {
		throw new Error(`The app would send its session unencrypted to ${value}: use https.`);
	}
	return url.origin;
}

/**
 * Writes that origin into the bundle (`backend.txt`), which `src-tauri/build.rs` compiles into the
 * native side: so the two can't be of different servers.
 */
export const mobileBackendPlugin = (backend: string): Plugin => ({
	name: "fieldworks:mobile-backend",
	generateBundle() {
		if (this.environment.name === "client") {
			this.emitFile({ type: "asset", fileName: "backend.txt", source: backend });
		}
	},
});
