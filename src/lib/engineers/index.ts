export * from "./display.ts";

import type { Absence } from "./extensions.ts";

/** Inclusive days off. An open absence has no known return date. */
export function absentOn(rows: readonly Absence[], day: Temporal.PlainDate, through = day) {
	return rows.filter(
		(a) =>
			Temporal.PlainDate.compare(a.start, through) <= 0 &&
			(!a.end || Temporal.PlainDate.compare(day, a.end) <= 0),
	);
}
