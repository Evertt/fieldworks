import { MAX_WORK_MINUTES, minutesBetween, suggestEntry, type Visit } from "./time.ts";

/** The quick save only covers one representable interval of the engineer's own work.
 * The ordinary editor is also useful for overnight work and corrections. */
export function reviewInterval(visit: Visit, now: Temporal.Instant, zone: string) {
	const from = visit.startedAt;
	if (!from || visit.completedAt || Temporal.Instant.compare(from, now) >= 0) return;
	const local = from.toZonedDateTimeISO(zone);
	const end = now.toZonedDateTimeISO(zone);
	if (!local.toPlainDate().equals(end.toPlainDate()) || local.offset !== end.offset) return;
	const entry = suggestEntry(visit, [], now, zone);
	if (!entry.workStart || entry.workEnd <= entry.workStart) return;
	const duration = minutesBetween(entry.workStart, entry.workEnd);
	if (duration > MAX_WORK_MINUTES) return;
	return { ...entry, duration };
}
