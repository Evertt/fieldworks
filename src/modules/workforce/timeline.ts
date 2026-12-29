import { dayOf, getTimeZone } from "#lib/dates.ts";
import { MAX_WORK_MINUTES, minutesBetween } from "#lib/orders/index.ts";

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
	const untimed = rows.filter((row) => !row.time);
	return { timed, untimed, ...review(day, timed, untimed) };
}

type Timed = TimelineRow & { time: Interval };

/** A duration could fit any free interval. Wait for recorded times instead of filling it twice. */
function review(day: WorkDay, timed: Timed[], untimed: TimelineRow[]) {
	const overlaps = new Set<string>();
	const overnight = new Set<string>();
	const occupied = (from: Temporal.Instant, to: Temporal.Instant) =>
		day.moved.some(
			(leg) =>
				Temporal.Instant.compare(leg.from, to) < 0 && Temporal.Instant.compare(from, leg.to) < 0,
		);
	let latest: Timed | undefined;
	for (const row of timed) {
		if (dayOf(row.time.from).equals(day.date) && occupied(row.time.from, row.time.to))
			overlaps.add(row.key);
		if (day.carryEnd && Temporal.Instant.compare(row.time.from, day.carryEnd) < 0) {
			overnight.add(row.key);
			overlaps.add(row.key);
		}
		if (latest && Temporal.Instant.compare(row.time.from, latest.time.to) < 0) {
			overlaps.add(row.key);
			overlaps.add(latest.key);
		}
		if (!latest || Temporal.Instant.compare(row.time.to, latest.time.to) > 0) latest = row;
	}
	const incomplete =
		day.away ||
		timed.some(({ time }) => !dayOf(time.from).equals(day.date)) ||
		untimed.some(
			({ item }) =>
				item.kind !== "deduction" && (item.kind !== "leg" || item.leg.actual?.source !== "skipped"),
		) ||
		day.orders.some((row) => row.extraMinutes || row.correctionMinutes) ||
		day.entries.some((row) => row.correctionMinutes);
	const gaps = new Map<string, { start: string; end: string }>();
	if (!incomplete && !overlaps.size) {
		for (let i = 1; i < timed.length; i++) {
			const left = timed[i - 1].time;
			const right = timed[i].time;
			if (!dayOf(left.to).equals(day.date) || !dayOf(right.from).equals(day.date)) continue;
			const minutes = left.to.until(right.from).total("minutes");
			// A clock change can make elapsed minutes disagree with the editable local times.
			if (
				minutes >= 15 &&
				!occupied(left.to, right.from) &&
				minutes <= MAX_WORK_MINUTES &&
				left.end < right.start &&
				minutes === minutesBetween(left.end, right.start)
			)
				gaps.set(timed[i].key, { start: left.end, end: right.start });
		}
	}
	return { overlaps, overnight, gaps };
}
