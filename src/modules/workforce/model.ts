import { minutesBetween, MAX_WORK_MINUTES } from "#lib/orders/index.ts";

export const compare = (a: Temporal.PlainDate, b: Temporal.PlainDate) =>
	Temporal.PlainDate.compare(a, b);
export const defaults = { weekly: 2400, allowance: 0 };
export type Period = {
	start: Temporal.PlainDate;
	end: Temporal.PlainDate | null;
	typeId: number | null;
};
export function covers(row: Period, day: Temporal.PlainDate) {
	return (
		compare(row.start, day) <= 0 &&
		(!row.end || compare(day, row.end) < (row.typeId === null ? 0 : 1))
	);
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
