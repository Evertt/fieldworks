import { expect, test } from "vite-plus/test";
import { render } from "vitest-browser-svelte";

import MonthCalendar from "#lib/components/month-calendar.svelte";

test("shows the month's whole weeks, what's on a day, and links to days and months", async () => {
	const { container } = await render(MonthCalendar, {
		day: new Temporal.PlainDate(2026, 2, 28),
		counts: new Map([["2026-02-10", 3]]),
		href: (day) => `#${day.toString()}`,
	});
	const days = [...container.querySelectorAll<HTMLElement>("[data-day]")];
	// February 2026 starts on a Sunday, so its weeks run from 26 January to 1 March.
	expect(days).toHaveLength(35);
	expect(days[0].dataset.day).toBe("2026-01-26");
	expect(days.at(-1)!.dataset.day).toBe("2026-03-01");
	expect(container.querySelector("[aria-current=date]")?.getAttribute("href")).toBe("#2026-02-28");
	expect(container.querySelector("[data-day='2026-02-10']")?.getAttribute("aria-label")).toContain(
		"3",
	);
	const months = [...container.querySelectorAll("a:not([data-day])")];
	expect(months.map((link) => link.getAttribute("href"))).toEqual(["#2026-01-01", "#2026-03-01"]);
});
