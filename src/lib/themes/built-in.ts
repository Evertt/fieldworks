import blueprint from "./blueprint.ts";
import brutalist from "./brutalist.ts";
import connect from "./connect.ts";
import harbor from "./harbor.ts";
import lagoon from "./lagoon.ts";
import neutral from "./neutral.ts";
import sorbet from "./sorbet.ts";
import type { Theme } from "./types.ts";

/**
 * The app's own themes. Each one is a single file with CSS variables (colours, radius, font) and
 * Tailwind classes per component part. To add one, create the file and register it here, and offer
 * it in a brand's `brand.json`.
 *
 * Apart from `index.ts`, which goes by the brand of the build: `scripts/brand.ts` checks a brand's
 * themes against these before there is one.
 */
export const builtInThemes = {
	neutral,
	harbor,
	lagoon,
	blueprint,
	brutalist,
	sorbet,
	connect,
} satisfies Record<string, Theme>;

export type BuiltInTheme = keyof typeof builtInThemes;
