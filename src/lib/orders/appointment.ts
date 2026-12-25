import { dayOf, getTimeZone } from "#lib/dates.ts";
import { formatNumber } from "#lib/i18n/index.ts";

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

/** The first and the last day of something, both included. */
export interface DaySpan {
	from: Temporal.PlainDate;
	until: Temporal.PlainDate;
}

/** The days of a job someone works on it, from its first day (0): see `order_worker_days`. */
export interface WorkerDays {
	fromDay: number;
	untilDay: number;
}

/** The days a job planned from `start` takes: only its first without an end, or with one that day. */
export function jobSpan(start: Temporal.Instant, end?: Temporal.Instant | null): DaySpan {
	const from = dayOf(start);
	// A job until midnight doesn't take the day that starts then.
	const until = end ? dayOf(end.subtract({ nanoseconds: 1 })) : from;
	return { from, until: Temporal.PlainDate.compare(until, from) > 0 ? until : from };
}

/** How many days `span` has. */
export const spanLength = ({ from, until }: DaySpan) => from.until(until).days + 1;

/**
 * The days of `job` that someone works on it: all without days of their own. A job that became
 * shorter than they say has them on its last day.
 */
export function workerSpan(job: DaySpan, own?: WorkerDays | null): DaySpan {
	if (!own) return job;
	const last = spanLength(job) - 1;
	return {
		from: job.from.add({ days: Math.min(own.fromDay, last) }),
		until: job.from.add({ days: Math.min(own.untilDay, last) }),
	};
}

/** Whether `day` is one of `span`'s. */
export const inSpan = (span: DaySpan, day: Temporal.PlainDate) =>
	Temporal.PlainDate.compare(day, span.from) >= 0 &&
	Temporal.PlainDate.compare(day, span.until) <= 0;

/** Every day of `span`. */
export const daysOf = (span: DaySpan) =>
	Array.from({ length: spanLength(span) }, (_, i) => span.from.add({ days: i }));

/** Which day of a job of several days `day` is, e.g. "day 2 of 3"; nothing for a job of one. */
export function dayOfJob(
	job: { scheduledFor: Temporal.Instant | null; scheduledUntil?: Temporal.Instant | null },
	day: Temporal.PlainDate,
) {
	if (!job.scheduledFor) return "";
	const span = jobSpan(job.scheduledFor, job.scheduledUntil);
	const total = spanLength(span);
	if (total === 1 || !inSpan(span, day)) return "";
	return m.orders_day_of({
		day: formatNumber(span.from.until(day).days + 1),
		total: formatNumber(total),
	});
}
