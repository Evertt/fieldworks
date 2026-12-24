import { currentDay } from "#lib/dates.ts";
import { yearBounds } from "#lib/schema.ts";

/** The year a page's `?year=` asks for (`<YearNav>`), up to this one; this one if it asks for none. */
export function askedYear(params: Pick<URLSearchParams, "get">): number {
	const thisYear = currentDay().year;
	const asked = Number(params.get("year") ?? thisYear);
	return Number.isInteger(asked) && asked >= yearBounds.min && asked <= thisYear ? asked : thisYear;
}
