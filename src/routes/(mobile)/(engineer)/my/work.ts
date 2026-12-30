/**
 * The rules of the engineer portal: how an engineer's work is grouped by day, and what a customer's
 * signature must be. What they can do with an order in each status is `fieldActions()` in
 * `#lib/orders/lifecycle.ts`.
 */

import { currentDay, dayOf } from "#lib/dates.ts";
import { formatLongDay, formatShortDay, formatTime } from "#lib/i18n/index.ts";
import { daysOf, jobSpan, MAX_JOB_DAYS, type WorkerDays, workerSpan } from "#lib/orders/index.ts";

/** On the phone, order-specific contact details take precedence over the customer's. */
export function jobContact(job: {
	contactName: string | null;
	contactPhone: string | null;
	contactEmail: string | null;
	customer: { contactName: string; phone: string; email: string };
}) {
	return {
		name: job.contactName ?? job.customer.contactName,
		phone: job.contactPhone ?? job.customer.phone,
		email: job.contactEmail ?? job.customer.email,
	};
}

/**
 * When an order is planned, as a card in its day's group shows it: the time, with the day too if
 * it's work left over from an earlier day.
 */
export function plannedTime(moment: Temporal.Instant, today = currentDay()) {
	return Temporal.PlainDate.compare(dayOf(moment), today) < 0
		? `${formatShortDay(moment)}, ${formatTime(moment)}`
		: formatTime(moment);
}

/** A day relative to today: `Today`, `Tomorrow` or e.g. `Friday 9 October`. */
export function dayLabel(day: Temporal.PlainDate, today = currentDay()) {
	const days = today.until(day).days;
	if (days === 0) return m.portal_today();
	if (days === 1) return m.portal_tomorrow();
	return formatLongDay(day);
}

export interface DayGroup<T> {
	/** The day, or `null` for orders of earlier days or without a date. */
	day: Temporal.PlainDate | null;
	label: string;
	orders: T[];
}

/**
 * Open orders by the day they're planned for (in the user's time zone), today's first, soonest
 * first; a job of several days on each day still to come that the engineer works on it. What's left
 * of earlier days comes right after today; orders without a date come last.
 */
export function groupByDay<
	T extends {
		scheduledFor: Temporal.Instant | null;
		scheduledUntil?: Temporal.Instant | null;
		/** The engineer's own days on it, if not all. */
		workerDays?: WorkerDays | null;
		/** Its place among the day's visits, for each day the office arranged. */
		places?: readonly { day: Temporal.PlainDate; position: number }[];
	},
>(orders: T[], today = currentDay()): DayGroup<T>[] {
	const days = new Map<string, T[]>();
	const left: T[] = [];
	const undated: T[] = [];
	const sorted = orders.toSorted((a, b) =>
		a.scheduledFor && b.scheduledFor
			? Temporal.Instant.compare(a.scheduledFor, b.scheduledFor)
			: Number(!a.scheduledFor) - Number(!b.scheduledFor),
	);
	for (const order of sorted) {
		if (!order.scheduledFor) {
			undated.push(order);
			continue;
		}
		const span = workerSpan(jobSpan(order.scheduledFor, order.scheduledUntil), order.workerDays);
		const from = Temporal.PlainDate.compare(span.from, today) > 0 ? span.from : today;
		// Imported jobs may be longer than one can be planned.
		const ahead = daysOf(span, { from, until: from.add({ days: MAX_JOB_DAYS }) });
		if (!ahead.length) left.push(order);
		for (const each of ahead) {
			const day = each.toString();
			days.set(day, [...(days.get(day) ?? []), order]);
		}
	}
	// Days as `yyyy-mm-dd` sort as text.
	const groups: DayGroup<T>[] = [...days]
		.sort(([a], [b]) => (a < b ? -1 : 1))
		.map(([text, dayOrders]) => {
			const day = Temporal.PlainDate.from(text);
			const place = (order: T) =>
				order.places?.find((each) => each.day.equals(day))?.position ?? Number.MAX_SAFE_INTEGER;
			return {
				day,
				label: dayLabel(day, today),
				orders: dayOrders.sort((a, b) => place(a) - place(b)),
			};
		});
	if (left.length) {
		const after = groups[0]?.day?.equals(today) ? 1 : 0;
		groups.splice(after, 0, { day: null, label: m.portal_left_over(), orders: left });
	}
	if (undated.length) groups.push({ day: null, label: m.portal_not_planned(), orders: undated });
	return groups;
}

export { optionalSignature, signature, MAX_SIGNATURE_LENGTH } from "#lib/signature.ts";
