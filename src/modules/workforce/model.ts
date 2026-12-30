import { getTimeZone } from "#lib/dates.ts";
import { appointment, minutesBetween, MAX_WORK_MINUTES } from "#lib/orders/index.ts";

export const compare = (a: Temporal.PlainDate, b: Temporal.PlainDate) =>
	Temporal.PlainDate.compare(a, b);
type StoredPeriod = {
	start: Temporal.PlainDate;
	end: Temporal.PlainDate | null;
	typeId: number | null;
	minutes: number | null;
};

/** Decode the storage convention once. All interval comparisons use inclusive lastDay. */
export function absence<T extends StoredPeriod>({ start, end, typeId, minutes, ...rest }: T) {
	if (typeId === null)
		return {
			...rest,
			kind: "sickness" as const,
			start,
			firstDayBack: end,
			lastDay: end && !start.equals(end) ? end.subtract({ days: 1 }) : end,
			typeId,
			minutes: null,
		};
	if (!end) throw Error("Leave requires a last day");
	return { ...rest, kind: "leave" as const, start, lastDay: end, typeId, minutes };
}
export function covers(row: ReturnType<typeof absence>, day: Temporal.PlainDate) {
	return compare(row.start, day) <= 0 && (!row.lastDay || compare(day, row.lastDay) <= 0);
}
export function duration(start: string | null, end: string | null, minutes: number) {
	if (!start && !end) return minutes;
	if (!start || !end || minutes) return 0;
	const elapsed = minutesBetween(start, end);
	return elapsed <= MAX_WORK_MINUTES ? elapsed : 0;
}
/** From `start` to `end` ("HH:MM") on a day: an earlier end is the next day's. */
export function interval(day: Temporal.PlainDate, start: string | null, end: string | null) {
	if (!start || !end) return;
	const from = appointment(day, start);
	const to = appointment(end < start ? day.add({ days: 1 }) : day, end);
	return { start, end, from, to };
}
/** The time of day of a moment, as a time field has it. */
export const clock = (instant: Temporal.Instant) =>
	instant.toZonedDateTimeISO(getTimeZone()).toPlainTime().toString({ smallestUnit: "minute" });
