import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import AppearanceSwitchers from "#lib/shells/appearance-switchers.svelte";

vi.mock("#lib/brand.ts", () => ({
	brand: { id: "acme", name: "Acme Service", themes: ["neutral"], defaultTheme: "neutral" },
}));

vi.mock("#lib/themes/theme.remote.ts", () => ({
	getMode: () => Promise.resolve("light"),
	getTheme: () => Promise.resolve("neutral"),
	setMode: vi.fn(),
	setTheme: vi.fn(),
}));

test("a brand with one theme has a mode to choose, but no theme", async () => {
	render(AppearanceSwitchers);

	await expect.element(page.getByRole("button", { name: "Colour mode: Light" })).toBeVisible();
	await expect.element(page.getByRole("button", { name: "Theme" })).not.toBeInTheDocument();
});
