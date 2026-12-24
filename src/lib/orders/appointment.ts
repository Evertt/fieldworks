import { getTimeZone } from "#lib/dates.ts";

export function appointment(
	day: Temporal.PlainDate,
	plainTime: string | Temporal.PlainTime,
	timeZone = getTimeZone(),
) {
	return day.toZonedDateTime({ timeZone, plainTime }).toInstant();
}
