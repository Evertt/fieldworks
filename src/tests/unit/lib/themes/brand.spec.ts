import { expect, test, vi } from "vite-plus/test";

import {
	DEFAULT_THEME,
	parseTheme,
	themeNames,
	themes,
	themeStylesheet,
} from "#lib/themes/index.ts";

// A brand that offers its own colours and one of the app's themes.
vi.mock("#lib/brand.ts", () => ({
	brand: {
		id: "acme",
		name: "Acme Service",
		themes: ["brand", "neutral"],
		defaultTheme: "brand",
		theme: {
			label: "Acme",
			vars: { "--primary": "#b3261e" },
			darkVars: { "--primary": "#ffb4ab" },
		},
	},
	hasWiki: false,
}));

test("a brand's themes are the ones it offers, its own among them", () => {
	expect(themeNames).toEqual(["brand", "neutral"]);
	expect(Object.keys(themes)).toEqual(["brand", "neutral"]);
	expect(themes.brand.label).toBe("Acme");
	expect(DEFAULT_THEME).toBe("brand");
});

test("a theme the brand doesn't offer becomes its default", () => {
	expect(parseTheme("lagoon")).toBe("brand");
	expect(parseTheme(undefined)).toBe("brand");
	expect(parseTheme("neutral")).toBe("neutral");
});

test("the page gets the brand's colours, and none of a theme it doesn't offer", () => {
	expect(themeStylesheet).toContain(
		':root[data-theme="brand"], [data-theme="brand"] { --primary: #b3261e; }',
	);
	expect(themeStylesheet).toContain(':root.dark[data-theme="brand"]');
	expect(themeStylesheet).not.toContain("lagoon");
});

test("a build without the wiki answers 404 there", async () => {
	const { load } = await import("#routes/(wiki)/wiki/+layout.ts");
	expect(load).toThrow(expect.objectContaining({ status: 404 }));
});
