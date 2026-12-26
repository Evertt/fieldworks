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

/** Someone's initials, where room is short: the first letters of their first and last name. */
export function initials(name: string) {
	const words = name.trim().split(/\s+/);
	const ends = words.length > 1 ? [words[0], words.at(-1)!] : words;
	return ends
		.map((word) => /^./su.exec(word)?.[0] ?? "")
		.join("")
		.toUpperCase();
}
