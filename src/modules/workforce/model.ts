import { minutesBetween, MAX_WORK_MINUTES } from "#lib/orders/index.ts";

export const compare = (a: Temporal.PlainDate, b: Temporal.PlainDate) =>
	Temporal.PlainDate.compare(a, b);
export const defaults = { weekly: 2400, allowance: 0 };
export type Period = {
	start: Temporal.PlainDate;
	end: Temporal.PlainDate | null;
	typeId: number | null;
};
export function lastAwayDay({ start, end, typeId }: Period) {
	return end && typeId === null && !start.equals(end) ? end.subtract({ days: 1 }) : end;
}
export function covers(row: Period, day: Temporal.PlainDate) {
	const last = lastAwayDay(row);
	return compare(row.start, day) <= 0 && (!last || compare(day, last) <= 0);
}
export function duration(start: string | null, end: string | null, minutes: number) {
	if (!start && !end) return minutes;
	if (!start || !end || minutes) return 0;
	const elapsed = minutesBetween(start, end);
	return elapsed <= MAX_WORK_MINUTES ? elapsed : 0;
}
export function weekdays(start: Temporal.PlainDate, end: Temporal.PlainDate) {
	let count = 0;
	for (let d = start; compare(d, end) <= 0; d = d.add({ days: 1 })) if (d.dayOfWeek <= 5) count++;
	return count;
}

export function absenceVersion(row: Period & { minutes: number | null; state: string }) {
	return [row.start, row.end, row.typeId, row.minutes, row.state].join("/");
}
