/** Shared by the sheet and the offline importer. */
export const defaults = { weekly: 2400, allowance: 0 };
export const dailyMinutes = (weekly: number) => Math.round(weekly / 5);
type LeavePeriod = {
	start: Temporal.PlainDate;
	lastDay: Temporal.PlainDate;
	minutes: number | null;
};

export function* workingDays(start: Temporal.PlainDate, lastDay: Temporal.PlainDate) {
	for (let day = start; day.until(lastDay).days >= 0; day = day.add({ days: 1 }))
		if (day.dayOfWeek <= 5) yield day;
}

/** Older imports stored one total without boundary hours. Use it once, filling weekdays
 * in order and keeping any remainder on the last weekday. New partials are single days. */
export function* leaveDays(
	{ start, lastDay, minutes }: LeavePeriod,
	weekly: (year: number) => number,
) {
	for (const day of workingDays(start, lastDay)) {
		const full = dailyMinutes(weekly(day.year));
		const last = day.until(lastDay).days < (day.dayOfWeek === 5 ? 3 : 1);
		const credit = minutes === null ? full : last ? minutes : Math.min(full, minutes);
		yield { day, minutes: credit };
		if (minutes !== null) minutes -= credit;
	}
}
