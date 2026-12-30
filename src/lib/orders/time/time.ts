/**
 * Time registered on an order (`order_time`): what its form takes, and how entries add up. An entry
 * is one engineer's visit or day: when they worked (or, for time taken over from elsewhere, only how
 * long), their travel there and back, and extra work. The order's labour (`order.laborHours`, which
 * its price follows) is the entries' payable time; travel is kept beside it.
 */
import * as v from "valibot";

import { formatKilometres, formatMinutes } from "#lib/i18n/index.ts";
import {
	date,
	hiddenInt,
	id,
	omittableText,
	optionalId,
	optionalTime,
	wholeIn,
} from "#lib/schema.ts";

/** The durations of an entry, in whole minutes. */
interface Durations {
	workMinutes: number;
	extraMinutes: number;
	correctionMinutes: number;
	travelToMinutes: number;
	travelBackMinutes: number;
	distanceTo: number;
	distanceBack: number;
}

/** The longest an entry's work lasts: beyond this, a time was mistyped. */
export const MAX_WORK_MINUTES = 16 * 60;

const DAY_MINUTES = 24 * 60;

/** `HH:MM` as minutes since midnight. */
const clockMinutes = (time: string) => {
	const [hours, minutes] = time.split(":").map(Number);
	return hours * 60 + minutes;
};

/** From `start` to `end` in minutes; an end before the start is the next day's. */
export const minutesBetween = (start: string, end: string) =>
	(clockMinutes(end) - clockMinutes(start) + DAY_MINUTES) % DAY_MINUTES;

/** What an entry counts for as labour. */
export const payableMinutes = (
	entry: Pick<Durations, "workMinutes" | "extraMinutes" | "correctionMinutes">,
) => entry.workMinutes + entry.extraMinutes + entry.correctionMinutes;

/** What entries add up to. */
export function timeTotals(entries: readonly Durations[]) {
	const sum = (of: (entry: Durations) => number) =>
		entries.reduce((total, entry) => total + of(entry), 0);
	return {
		payable: sum(payableMinutes),
		travel: sum((entry) => entry.travelToMinutes + entry.travelBackMinutes),
		distance: sum((entry) => entry.distanceTo + entry.distanceBack),
	};
}

/** Minutes as the hours an order keeps, to the hundredth. */
export const hoursOf = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

type Labour = Parameters<typeof payableMinutes>[0];

/** Travel alone doesn't establish an hourly breakdown. A correction to zero still does. */
export const recordsLabour = (entry: Labour) =>
	entry.workMinutes !== 0 || entry.extraMinutes !== 0 || entry.correctionMinutes !== 0;

/** What the price follows, and what the person reviewing the new total saw. */
export function labourBasis(laborHours: number, entries: readonly Labour[]) {
	const recorded = entries.some(recordsLabour);
	const minutes = recorded
		? entries.reduce((sum, entry) => sum + payableMinutes(entry), 0)
		: Math.round(laborHours * 60);
	return {
		minutes,
		typed: !recorded && laborHours > 0,
		key: JSON.stringify([laborHours, recorded ? minutes : null]),
	};
}

/** A proposed total for the whole crew, excluding the previous version of this entry. */
export function previewLabour(
	current: ReturnType<typeof labourBasis>,
	before: Labour | undefined,
	after: Labour | undefined,
) {
	const replacement = current.typed && !!after && recordsLabour(after);
	const minutes =
		(replacement ? 0 : current.minutes) -
		(before ? payableMinutes(before) : 0) +
		(after ? payableMinutes(after) : 0);
	return { minutes, replacement };
}

const minutes = () => v.optional(wholeIn({ max: DAY_MINUTES, message: m.orders_time_minutes }), 0);
const kilometres = () => v.optional(wholeIn({ max: 5000, message: m.orders_time_kilometres }), 0);

/** The form's fields. The office's alone: `engineerId` and `correctionMinutes`. */
const timeFields = v.object({
	orderId: id(),
	/** Absent from older installed clients. */
	laborBasis: v.optional(v.string()),
	version: v.optional(hiddenInt()),
	/** The entry to change; a new one without it. */
	entryId: v.optional(optionalId(), ""),
	engineerId: v.optional(optionalId(), ""),
	day: date(),
	workStart: optionalTime(),
	workEnd: optionalTime(),
	breakMinutes: minutes(),
	travelToMinutes: minutes(),
	travelBackMinutes: minutes(),
	distanceTo: kilometres(),
	distanceBack: kilometres(),
	/** Versioned route keys, only when this engineer entered the kilometres by hand. */
	manualTo: v.optional(v.string()),
	manualBack: v.optional(v.string()),
	previousSiteId: v.optional(id()),
	confirmOutbound: v.optional(v.boolean()),
	travelPolicy: v.optional(v.picklist(["hours", "order", "other"])),
	declaredReturn: v.optional(v.union([v.literal("other"), v.literal(""), id()])),
	extraMinutes: minutes(),
	extraDescription: omittableText(500),
	extraUnforeseen: v.optional(v.boolean(), false),
	correctionMinutes: v.optional(
		wholeIn({ min: -DAY_MINUTES, max: DAY_MINUTES, message: m.orders_time_minutes }),
		0,
	),
});

// The same dependent rules run on the phone and on the server. An entry without clocks
// may still be travel, extra work or a duration imported without a start and end.
export const timeSchema = v.pipe(
	timeFields,
	v.forward(
		v.partialCheck(
			[["workStart"], ["workEnd"]],
			({ workStart, workEnd }) => !workEnd || !!workStart,
			m.orders_time_start_missing,
		),
		["workStart"],
	),
	v.forward(
		v.partialCheck(
			[["workStart"], ["workEnd"]],
			({ workStart, workEnd }) => !workStart || !!workEnd,
			m.orders_time_end_missing,
		),
		["workEnd"],
	),
	v.forward(
		v.partialCheck(
			[["workStart"], ["workEnd"]],
			({ workStart, workEnd }) =>
				!workStart || !workEnd || minutesBetween(workStart, workEnd) <= MAX_WORK_MINUTES,
			m.orders_time_too_long,
		),
		["workEnd"],
	),
	v.forward(
		v.partialCheck(
			[["workStart"], ["workEnd"], ["breakMinutes"]],
			({ workStart, workEnd, breakMinutes }) =>
				!workStart || !workEnd || breakMinutes <= minutesBetween(workStart, workEnd),
			m.orders_time_break_too_long,
		),
		["breakMinutes"],
	),
	v.forward(
		v.partialCheck(
			[["extraMinutes"], ["extraDescription"]],
			({ extraMinutes, extraDescription }) => !extraMinutes || !!extraDescription,
			m.orders_time_extra_missing,
		),
		["extraDescription"],
	),
);

export type TimeInput = v.InferOutput<typeof timeSchema>;

export const timeSubmission = {
	clientKey: v.pipe(v.string(), v.uuid()),
	timeReview: v.pipe(v.string(), v.length(64)),
};

/** Only the assisted form requires a reviewed visit and labour preview. */
export const assistedTimeSchema = v.intersect([
	timeSchema,
	v.object(timeSubmission),
	// In the assisted form an omitted distance is unknown. A deliberate zero must be explicit.
	v.required(
		v.pick(timeFields, [
			"laborBasis",
			"travelToMinutes",
			"travelBackMinutes",
			"distanceTo",
			"distanceBack",
		]),
		m.validation_required,
	),
]);

/** What the engineer's app knows of a visit from the buttons they pressed. */
export interface Visit {
	/** Available on an active visit the engineer may submit. */
	timeReview?: string;
	departedAt: Temporal.Instant | null;
	startedAt: Temporal.Instant | null;
	completedAt: Temporal.Instant | null;
}

/** Offer a ride only when there's a single driver to choose from on the first entry. */
export function sharedRide<
	T extends {
		day: Temporal.PlainDate;
		changeable: boolean;
		travelToMinutes: number;
		distanceTo: number;
	},
>(entries: readonly T[], day: string) {
	const sameDay = entries.filter((entry) => entry.day.toString() === day);
	if (sameDay.some((entry) => entry.changeable)) return;
	const rides = sameDay.filter((entry) => entry.travelToMinutes > 0 && entry.distanceTo > 0);
	return rides.length === 1 ? rides[0] : undefined;
}

/** `moment`'s time of day in `timeZone`, to the nearest five minutes. */
function roundedTime(moment: Temporal.Instant, timeZone: string) {
	return moment
		.toZonedDateTimeISO(timeZone)
		.round({ smallestUnit: "minute", roundingIncrement: 5 })
		.toPlainTime()
		.toString({ smallestUnit: "minute" });
}

type VisitEntry = { day: Temporal.PlainDate; workEnd: string | null; changeable?: boolean };

const entriesOn = (day: Temporal.PlainDate, entries: readonly VisitEntry[]) =>
	entries.filter((entry) => entry.changeable !== false && entry.day.equals(day));

export const hasEntryOn = (day: Temporal.PlainDate, entries: readonly VisitEntry[]) =>
	entriesOn(day, entries).length > 0;

/**
 * What a new entry starts with, so an engineer mostly has to agree: from when they started (or
 * where today's last entry ended) until they completed the job, or now; the travel there from when
 * they set out. Only today's moments count: an older visit is typed in.
 */
export function suggestEntry(
	visit: Visit,
	entries: readonly VisitEntry[],
	now: Temporal.Instant,
	timeZone: string,
) {
	const dayIn = (moment: Temporal.Instant) => moment.toZonedDateTimeISO(timeZone).toPlainDate();
	const done = visit.completedAt;
	const until = done ?? now;
	const day = dayIn(until);
	const today = entriesOn(day, entries);
	const started = visit.startedAt && dayIn(visit.startedAt).equals(day) ? visit.startedAt : null;
	if (today.length) {
		const last = today
			.map((entry) => entry.workEnd ?? "")
			.sort()
			.at(-1);
		return { day, workStart: last ?? "", workEnd: "", travelToMinutes: 0, travelBackMinutes: 0 };
	}
	if (!started)
		return { day, workStart: "", workEnd: "", travelToMinutes: 0, travelBackMinutes: 0 };
	const travelled =
		visit.departedAt && dayIn(visit.departedAt).equals(day)
			? Math.round(visit.departedAt.until(started).total("minutes") / 5) * 5
			: 0;
	return {
		day,
		workStart: roundedTime(started, timeZone),
		workEnd: roundedTime(until, timeZone),
		travelToMinutes: Math.max(0, travelled),
		travelBackMinutes: 0,
	};
}

/** Travel in one line, e.g. "35 min · 24 km"; empty without any. */
export const travelLine = (minutes: number, distance: number) =>
	[
		...(minutes ? [formatMinutes(minutes)] : []),
		...(distance ? [formatKilometres(distance)] : []),
	].join(" · ");

/** What an entry says under its day and who worked: when, their travel, extra work, a correction. */
export function timeLines(
	entry: Durations & {
		workStart: string | null;
		workEnd: string | null;
		breakMinutes: number;
		extraDescription: string | null;
		extraUnforeseen: boolean;
	},
) {
	const { workStart, workEnd } = entry;
	const travel = travelLine(
		entry.travelToMinutes + entry.travelBackMinutes,
		entry.distanceTo + entry.distanceBack,
	);
	const lines: string[] = [];
	if (workStart && workEnd) {
		const pause = entry.breakMinutes
			? ` · ${m.orders_time_with_break({ minutes: formatMinutes(entry.breakMinutes) })}`
			: "";
		lines.push(m.orders_time_times({ start: workStart, end: workEnd }) + pause);
	}
	if (travel) lines.push(`${m.orders_time_travel()}: ${travel}`);
	if (entry.extraMinutes) {
		const unforeseen = entry.extraUnforeseen ? ` (${m.orders_time_unforeseen()})` : "";
		const what = entry.extraDescription ? ` · ${entry.extraDescription}` : "";
		lines.push(
			`${m.orders_time_extra_title()}: ${formatMinutes(entry.extraMinutes)}${unforeseen}${what}`,
		);
	}
	if (entry.correctionMinutes)
		lines.push(`${m.orders_time_corrected()}: ${formatMinutes(entry.correctionMinutes)}`);
	return lines;
}
