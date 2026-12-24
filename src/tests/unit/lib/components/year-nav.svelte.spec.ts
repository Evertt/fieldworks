import { expect, test, vi } from "vite-plus/test";
import { render } from "vitest-browser-svelte";

import YearNav from "#lib/components/year-nav.svelte";

/** The two steps, by where they lead (a link's address), or whether they can be pressed. */
const steps = (container: Element) =>
	[...container.querySelectorAll("[data-slot=button]")].map(
		(step) => step.getAttribute("href") ?? !step.matches(":disabled, [aria-disabled=true]"),
	);

test("links to the year before and after, up to the last", async () => {
	const href = (year: number) => `#${year}`;
	const { container, rerender } = await render(YearNav, { year: 2025, max: 2026, href });
	expect(steps(container)).toEqual(["#2024", "#2026"]);
	expect(container.querySelector("[data-year]")?.textContent).toBe("2025");
	await rerender({ year: 2026, max: 2026, href });
	expect(steps(container)).toEqual(["#2025", false]);
});

test("without links it changes the page's own year", async () => {
	const changed = vi.fn();
	const { getByRole, container } = await render(YearNav, {
		get year() {
			return 2000;
		},
		set year(value: number) {
			changed(value);
		},
	});
	expect(steps(container)).toEqual([false, true]);
	await getByRole("button", { name: "The year after" }).click();
	expect(changed).toHaveBeenCalledWith(2001);
});
