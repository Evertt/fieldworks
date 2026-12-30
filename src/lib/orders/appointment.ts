import { dayOf, getTimeZone } from "#lib/dates.ts";
import { formatNumber } from "#lib/i18n/index.ts";

export function appointment(
	day: Temporal.PlainDate,
	plainTime: string | Temporal.PlainTime,
	timeZone = getTimeZone(),
) {
	return day.toZonedDateTime({ timeZone, plainTime }).toInstant();
}

/** The most days a job takes: more is a mistyped year. */
export const MAX_JOB_DAYS = 366;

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

/** The days of `span`, of those `within`: a job may be long, and a page shows some weeks of it. */
export function daysOf(span: DaySpan, within: DaySpan) {
	const from = Temporal.PlainDate.compare(span.from, within.from) > 0 ? span.from : within.from;
	const until =
		Temporal.PlainDate.compare(span.until, within.until) < 0 ? span.until : within.until;
	return Array.from({ length: Math.max(0, spanLength({ from, until })) }, (_, i) =>
		from.add({ days: i }),
	);
}

/** When an order is planned. */
export interface Planned {
	scheduledFor: Temporal.Instant | null;
	scheduledUntil?: Temporal.Instant | null;
}

/** Someone who works on an order, and which of its days if not all (`crewOf()` on the server). */
export interface CrewMember {
	id: number;
	days: WorkerDays | null;
}

/** The days `member` works on `job`; none while it isn't planned. */
export const memberSpan = (job: Planned, member?: Pick<CrewMember, "days">) =>
	job.scheduledFor
		? workerSpan(jobSpan(job.scheduledFor, job.scheduledUntil), member?.days)
		: undefined;

/** Those of `crew` who work on `job` on `day`: the one answer to who is where, when. */
export const crewOn = <M extends CrewMember>(
	job: Planned,
	crew: readonly M[],
	day: Temporal.PlainDate,
) =>
	crew.filter((member) => {
		const span = memberSpan(job, member);
		return !!span && inSpan(span, day);
	});

/**
 * Whether someone assigned to `job` works on it on `day`. Without days of their own they're on it
 * whenever it is, also while it has no date or runs over.
 */
export function worksOn(
	job: Planned,
	days: WorkerDays | null | undefined,
	day: Temporal.PlainDate,
) {
	if (!days) return true;
	const span = memberSpan(job, { days });
	return !!span && inSpan(span, day);
}

/** The last day of `job` if it started on `first`; empty for one that takes a day (a form's field). */
export function lastDayFrom(job: Planned, first?: Temporal.PlainDate) {
	const span = memberSpan(job);
	return span && first && spanLength(span) > 1
		? first.add({ days: spanLength(span) - 1 }).toString()
		: "";
}

/** When a job of several days ends on its last, unless it had another time. */
const DAY_ENDS = "17:00";

/**
 * The window of a job that is planned from `start`: the one rule for moving it, on the server and
 * for what a page shows before the server answers. A job of several days keeps how many it takes and
 * the time it ends at; one within a day how long it takes. `until` says its last day instead
 * (`null`: it takes only one).
 */
export function movedWindow(
	previous: Planned,
	start: Temporal.Instant,
	until?: Temporal.PlainDate | null,
) {
	const first = dayOf(start);
	const { scheduledFor: from, scheduledUntil: end } = previous;
	const span = from && end ? jobSpan(from, end) : undefined;
	const length = span ? spanLength(span) : 1;
	const last = until === undefined ? first.add({ days: length - 1 }) : (until ?? first);
	if (last.equals(first)) {
		const kept = length === 1 && from && end ? start.add(from.until(end)) : null;
		return { scheduledFor: start, scheduledUntil: kept };
	}
	if (length === 1 || !end)
		return { scheduledFor: start, scheduledUntil: appointment(last, DAY_ENDS) };
	const ended = end.toZonedDateTimeISO(getTimeZone());
	// One that ended at midnight ends when its last day does.
	const day = ended.toPlainDate().equals(span!.until) ? last : last.add({ days: 1 });
	return { scheduledFor: start, scheduledUntil: appointment(day, ended.toPlainTime()) };
}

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
