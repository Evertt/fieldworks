import { getTimeZone } from "#lib/dates.ts";

import type { Worker, Leg, Entry } from "./week.ts";

export type WorkDay = Worker["days"][number];
type Visit = WorkDay["orders"][number];
type Retained = WorkDay["standalone"][number];
type Item =
	| { kind: "visit" | "deduction"; visit: Visit }
	| { kind: "leg"; visit: Visit; leg: Leg }
	| { kind: "retained"; actual: Retained }
	| { kind: "entry" | "drive"; entry: Entry }
	| { kind: "absence"; minutes: number };

export interface Interval {
	start: string;
	end: string;
	from: Temporal.Instant;
	to: Temporal.Instant;
}
export interface TimelineRow {
	key: string;
	item: Item;
	time?: Interval;
}

const clock = (instant: Temporal.Instant) =>
	instant.toZonedDateTimeISO(getTimeZone()).toPlainTime().toString({ smallestUnit: "minute" });
function interval(
	day: Temporal.PlainDate,
	start: string | null,
	end: string | null,
): Interval | undefined {
	if (!start || !end) return;
	const timeZone = getTimeZone();
	const from = day.toZonedDateTime({ timeZone, plainTime: start }).toInstant();
	const to = (end < start ? day.add({ days: 1 }) : day)
		.toZonedDateTime({ timeZone, plainTime: end })
		.toInstant();
	return { start, end, from, to };
}

function actualTime(actual: Leg["actual"] | Retained): Interval | undefined {
	if (!actual?.startedAt || !actual.endedAt) return;
	const { startedAt: from, endedAt: to } = actual;
	return { start: clock(from), end: clock(to), from, to };
}

/** A zero-net correction must not hide the original interval or its editor. */
export const hasWork = (entry: Entry) =>
	Boolean(entry.minutes || entry.correctionMinutes || entry.start || entry.end);

/** Display only recorded times. Never reconstruct a journey, a pause or the time of an adjustment. */
export function timeline(day: WorkDay) {
	const rows: TimelineRow[] = [];
	for (const visit of day.orders) {
		const time = interval(day.date, visit.workStart, visit.workEnd);
		if (time || visit.minutes || visit.correctionMinutes || visit.extraMinutes)
			rows.push({ key: "visit/" + visit.id, item: { kind: "visit", visit }, time });
		if (visit.breakMinutes)
			rows.push({ key: "deduction/" + visit.id, item: { kind: "deduction", visit } });
		for (const leg of visit.legs) {
			if (!leg.actual && !leg.statedMinutes && !leg.statedDistance) continue;
			rows.push({
				key: leg.leg + "/" + visit.id,
				item: { kind: "leg", visit, leg },
				time: actualTime(leg.actual),
			});
		}
	}
	for (const actual of day.standalone)
		rows.push({
			key: "retained/" + actual.id,
			item: { kind: "retained", actual },
			time: actualTime(actual),
		});
	for (const entry of day.entries) {
		if (hasWork(entry))
			rows.push({
				key: "entry/" + entry.id,
				item: { kind: "entry", entry },
				time: interval(day.date, entry.start, entry.end),
			});
		if (entry.travel || entry.distance)
			rows.push({ key: "drive/" + entry.id, item: { kind: "drive", entry } });
	}
	if (day.absence) rows.push({ key: "absence", item: { kind: "absence", minutes: day.absence } });
	const timed = rows
		.filter((row): row is TimelineRow & { time: Interval } => !!row.time)
		.toSorted((a, b) => Temporal.Instant.compare(a.time.from, b.time.from));
	return { timed, untimed: rows.filter((row) => !row.time) };
}
