import { expect, test } from "vite-plus/test";

import { askedYear } from "#lib/components/year-nav.ts";
import { currentDay } from "#lib/dates.ts";

test("takes the year a page's address asks for, or this one for none, a later one or nonsense", () => {
	const thisYear = currentDay().year;
	const asked = (search: string) => askedYear(new URLSearchParams(search));
	expect(asked("year=2024")).toBe(2024);
	for (const search of ["", `year=${thisYear + 1}`, "year=1999", "year=x", "year=2024.5"]) {
		expect(asked(search)).toBe(thisYear);
	}
});
