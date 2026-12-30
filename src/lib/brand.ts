/**
 * The brand this build is for (`brands/<id>/`, docs/plans/white-label.md): Fieldworks, unless `BRAND`
 * named another. Fixed when the app, the website or the server is built (`vite.config.ts`), so code
 * that plain Node runs (the seed, the scripts) can't import this: it asks `scripts/brand.ts`.
 */
import type { BuiltInTheme } from "./themes/built-in.ts";
import type { Theme } from "./themes/types.ts";

/** What the pages and the server know of their brand. */
export interface Brand {
	/** Its folder's name. */
	id: string;
	name: string;
	/** Its app's in the stores, which push messages to the app are addressed to. */
	identifier: string;
	/** Only a currentColor mark is inline. A full-colour mark is a self-contained image. */
	mark: { svg: string } | { src: string };
	/** Who its mail is from, unless `MAIL_FROM` says so. */
	mailFrom: string;
	/** The themes it offers; `brand` is its own (`theme`). */
	themes: (BuiltInTheme | "brand")[];
	defaultTheme: BuiltInTheme | "brand";
	/** Its own colours (`theme.json`), if it offers them. */
	theme?: Pick<Theme, "label" | "vars" | "darkVars">;
}

export const brand: Brand = __BRAND__;

/** Whether this build shows the wiki, which describes Fieldworks and links to its source. */
export const hasWiki = brand.id === "fieldworks";
