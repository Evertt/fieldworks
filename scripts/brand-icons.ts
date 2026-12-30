import { execFileSync } from "node:child_process";
import { hash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { BrandDefinition } from "./brand.ts";

/** With sizes, one NxN.png per size. Without, Tauri's full set of native icons. */
export function renderIcons(icon: string, output: string, sizes?: number[]) {
	const cli = fileURLToPath(import.meta.resolve("@tauri-apps/cli/tauri.js"));
	execFileSync(process.execPath, [
		cli,
		"icon",
		icon,
		"--output",
		output,
		...(sizes ? ["--png", sizes.join(",")] : []),
	]);
}

const icons = [
	{ src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
	{ src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
	{ src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

/** SvelteKit scans files.assets at startup, including for the service worker and in dev. */
export function brandAssets(root: string, brand: BrandDefinition) {
	const icon = join(brand.folder, "icon.svg");
	const target = `.svelte-kit/brand-assets/${brand.id}`;
	const folder = join(root, target);
	cpSync(join(root, "static"), folder, { recursive: true });

	// Vitest loads the config for each project. Render a drawing only once.
	const cache = join(root, ".svelte-kit/brand-icons", hash("sha256", readFileSync(icon)));
	const sizes = [180, 192, 512];
	const png = (size: number) => join(cache, `${size}x${size}.png`);
	if (!sizes.every((size) => existsSync(png(size)))) {
		mkdirSync(cache, { recursive: true });
		renderIcons(icon, cache, sizes);
	}
	for (const size of sizes) {
		copyFileSync(
			png(size),
			join(folder, size === 180 ? "apple-touch-icon.png" : `icon-${size}.png`),
		);
	}
	copyFileSync(icon, join(folder, "favicon.svg"));
	const manifest = {
		id: "/",
		name: brand.name,
		short_name: brand.name,
		start_url: "/",
		scope: "/",
		display: "standalone",
		background_color: "#ffffff",
		theme_color: brand.themeColor,
		icons,
	};
	writeFileSync(join(folder, "manifest.webmanifest"), JSON.stringify(manifest));
	return target;
}
