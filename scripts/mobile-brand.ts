/**
 * What `mobile:ios` and `mobile:android` share: which brand they build (`scripts/brand.ts`), for which
 * server, and the project Tauri makes for it (docs/agents/mobile.md, "Building").
 *
 * - `--brand acme`: another brand than Fieldworks.
 * - `--server http://localhost:4310`: another server than the brand's own, to try the app out.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { renderIcons } from "./brand-icons.ts";
import { type BrandDefinition, readBrand } from "./brand.ts";
import { mobileBackend } from "./mobile-routes.ts";

export const brandOptions = {
	brand: { type: "string", default: "fieldworks" },
	server: { type: "string" },
} as const;

/** Where the brand's icon goes in every size, with an `ios/` and an `android/` folder. */
const iconsOf = (root: string, { id }: BrandDefinition) => join(root, "src-tauri/target/icons", id);

/** What of `src-tauri/tauri.conf.json` is the brand's, which Tauri merges over it. */
function tauriConfig(root: string, brand: BrandDefinition) {
	const { name, identifier } = brand;
	const base = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8")) as {
		app: { windows: object[] };
	};
	// A list is replaced as a whole.
	const windows = base.app.windows.map((window) => ({ ...window, title: name }));
	// A window's own icon, which no phone shows, but it goes into the program.
	const icon = [join(iconsOf(root, brand), "32x32.png")];
	// What only this brand's app says of itself, such as the answer to Apple's encryption question.
	const infoPlist = join(brand.folder, "Info.ios.plist");
	const iOS = existsSync(infoPlist) ? { infoPlist } : {};
	return JSON.stringify({ productName: name, identifier, app: { windows }, bundle: { icon, iOS } });
}

/** The brand and server to build for, from the command's options; says so, as neither shows later. */
export function mobileBuild(
	root: string,
	options: { brand: string; server?: string },
	environment = process.env,
) {
	// It used to choose the server. Ignored, an old `export` would quietly build for the brand's own.
	if (environment.MOBILE_BACKEND && options.server === undefined) {
		throw new Error("MOBILE_BACKEND no longer chooses the server: unset it, and pass --server.");
	}
	const brand = readBrand(root, options.brand);
	const server = mobileBackend(options.server ?? brand.server);
	const config = tauriConfig(root, brand);
	return {
		brand,
		server,
		/** For Tauri's own commands: `tauri ios init --config <config>`. */
		config,
		/** For what they run, and for a cargo that runs without them. */
		env: { BRAND: brand.id, MOBILE_BACKEND: server, TAURI_CONFIG: config },
	};
}

/**
 * Sees to it that Tauri's project in `folder` (`src-tauri/gen/apple`) is this brand's: `init` makes
 * it. Tauri writes the name and identifier in many of its files when it makes one, and leaves them
 * as they are after that, also when asked to `init` again; so another brand's project goes.
 */
export function ensureProject(folder: string, config: string, init: () => void) {
	const stamp = join(folder, "brand.json");
	if (existsSync(stamp) && readFileSync(stamp, "utf8") === config) return;
	rmSync(folder, { recursive: true, force: true });
	init();
	// Last, so a project that was only half made is made again.
	writeFileSync(stamp, config);
}

/** Makes the brand's icon in every size, before Tauri asks for one, and answers their folder. */
export function nativeIcons(root: string, brand: BrandDefinition) {
	const icons = iconsOf(root, brand);
	rmSync(icons, { recursive: true, force: true });
	mkdirSync(icons, { recursive: true });
	renderIcons(join(brand.folder, "icon.svg"), icons);
	return icons;
}
