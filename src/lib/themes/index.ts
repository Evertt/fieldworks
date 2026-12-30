import { brand } from "#lib/brand.ts";

import { type BuiltInTheme, builtInThemes } from "./built-in.ts";
import type { Theme } from "./types.ts";

/** One of the app's own themes, or the brand's (`theme.json` in its folder). */
export type ThemeName = BuiltInTheme | "brand";

/** The themes to choose from: what the brand of this build offers, in its order. */
export const themeNames = brand.themes as [ThemeName, ...ThemeName[]];

/** Those themes. Only the names in `themeNames` are in it: `parseTheme()` takes any other to the default. */
export const themes = Object.fromEntries(
	themeNames.map((name) => [name, name === "brand" ? brand.theme : builtInThemes[name]]),
) as Record<ThemeName, Theme>;

export const THEME_COOKIE = "theme";

/** The theme of whoever hasn't chosen one. */
export const DEFAULT_THEME: ThemeName = brand.defaultTheme;

/**
 * The theme `value` names, or the default if this build has no such theme: a cookie from before it
 * was taken away, or in an installed app the answer of a server that is newer than the app.
 */
export const parseTheme = (value: string | undefined): ThemeName =>
	themeNames.find((name) => name === value) ?? DEFAULT_THEME;

/** The light/dark mode preference; `system` follows the operating system. */
export const modes = ["light", "dark", "system"] as const;

export type Mode = (typeof modes)[number];

export const MODE_COOKIE = "mode";

export const parseMode = (value: string | undefined): Mode =>
	modes.find((mode) => mode === value) ?? "system";

const declarations = (vars: Record<string, string>) =>
	Object.entries(vars)
		.map(([property, value]) => `${property}: ${value};`)
		.join(" ");

/**
 * Every theme's variables as CSS. Each theme is scoped to `[data-theme]`, so any element can
 * preview a theme (like the switcher's swatches); `:root` raises specificity so the page's theme
 * wins over the defaults in `layout.css`. Dark variables apply under the `.dark` class.
 */
export const themeStylesheet = Object.entries(themes)
	.flatMap(([name, theme]) => [
		theme.vars &&
			`:root[data-theme="${name}"], [data-theme="${name}"] { ${declarations(theme.vars)} }`,
		theme.darkVars &&
			`:root.dark[data-theme="${name}"], .dark [data-theme="${name}"] { ${declarations(theme.darkVars)} }`,
	])
	.filter(Boolean)
	.join("\n");
