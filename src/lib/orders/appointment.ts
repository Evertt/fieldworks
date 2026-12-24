import { getTimeZone } from "#lib/dates.ts";

export function appointment(
	day: Temporal.PlainDate,
	plainTime: string | Temporal.PlainTime,
	timeZone = getTimeZone(),
) {
	return day.toZonedDateTime({ timeZone, plainTime }).toInstant();
}

/** A job with no explicit end occupies two elapsed hours, including as a trip stop. */
export const JOB_HOURS = 2;
export const jobEnd = (start: Temporal.Instant, end?: Temporal.Instant | null) =>
	end && Temporal.Instant.compare(end, start) > 0 ? end : start.add({ hours: JOB_HOURS });
