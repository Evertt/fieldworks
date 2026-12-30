import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
import { currentDay, getTimeZone } from "#lib/dates.ts";

import type { TimeEntry } from "../server/work-record.ts";
import { reviewInterval } from "./review.ts";
import { saveOrderTime } from "./time.remote.ts";
import {
	hasEntryOn,
	labourBasis,
	minutesBetween,
	previewLabour,
	suggestEntry,
	timeSchema,
	type Visit,
} from "./time.ts";
import { travelProposal, type TravelSource } from "./travel-proposal.svelte.ts";

/** What the dialog's fields start with: an entry's, or a new one's. */
type Start = Partial<Omit<TimeEntry, "day">> & { day: Temporal.PlainDate };

/**
 * The time entry being registered or changed, in the time card's dialog or, for an engineer about to
 * complete the job, reviewed on the page (`beginReview()`). One at a time, with its travel.
 */
export function timeEntry(
	source: TravelSource & {
		order: () => { engineerId: number | null; laborHours: number };
		visit: () => Visit;
	},
) {
	const { entries } = source;
	let start = $state.raw<Start | null>(null);
	const shown = new ShownRecord(() => start);
	const form = $derived(saveOrderTime.for(shown.key).preflight(timeSchema));
	const fields = $derived(form.fields);

	/** The order's labour now, and as it was when the dialog opened. */
	const latest = $derived(labourBasis(source.order().laborHours, entries()));
	let basis = $state.raw<ReturnType<typeof labourBasis>>();
	let previous = $state.raw<TimeEntry>();

	let review = $state.raw<{
		opening: string;
		interval: NonNullable<ReturnType<typeof reviewInterval>>;
		token: string;
		labour: ReturnType<typeof labourBasis>;
	}>();

	const travel = travelProposal(source, {
		start: () => start,
		day: () => fields.day.value() ?? start?.day.toString(),
		opening: () => review?.opening ?? shown.key,
		open: () => shown.open,
		reviewing: () => !!review,
	});

	/** The labour once this is saved; nothing while its times don't add up. */
	const proposed = $derived.by(() => {
		if (!start || !basis) return;
		const from = fields.workStart.value() ?? start.workStart;
		const to = fields.workEnd.value() ?? start.workEnd;
		if (!!from !== !!to) return;
		const workMinutes =
			from && to
				? minutesBetween(from, to) - (fields.breakMinutes.value() ?? 0)
				: previous && !previous.workStart
					? previous.workMinutes
					: 0;
		const extraMinutes = fields.extraMinutes.value() ?? 0;
		const correctionMinutes = source.office()
			? (fields.correctionMinutes.value() ?? 0)
			: (previous?.correctionMinutes ?? 0);
		if (workMinutes < 0 || workMinutes + extraMinutes + correctionMinutes < 0) return;
		return previewLabour(latest, previous, { workMinutes, extraMinutes, correctionMinutes });
	});

	function begin() {
		basis = latest;
		previous = undefined;
		travel.begin();
		start = {
			engineerId: source.order().engineerId,
			...suggestEntry(source.visit(), entries(), Temporal.Now.instant(), getTimeZone()),
		};
	}

	return {
		travel,
		shown,
		get form() {
			return form;
		},
		get start() {
			return start;
		},
		get latest() {
			return latest;
		},
		get basis() {
			return basis;
		},
		get proposed() {
			return proposed;
		},
		get review() {
			return review;
		},

		add() {
			review = undefined;
			begin();
			shown.open = true;
		},
		change(entry: TimeEntry) {
			review = undefined;
			basis = latest;
			previous = entry;
			travel.show(entry);
			start = entry;
			shown.open = true;
		},

		/** Proposes the work since the start of the job, where one interval can say it. */
		beginReview() {
			const { timeReview: token } = source.visit();
			const now = Temporal.Now.instant();
			if (shown.open || !token || hasEntryOn(currentDay(), entries())) return;
			const interval = reviewInterval(source.visit(), now, getTimeZone());
			if (!interval) return;
			begin();
			start = interval;
			review = { opening: now.toString(), interval, token, labour: latest };
		},
		/** Moves the end of the reviewed work to now. Answers whether it could. */
		untilNow() {
			const interval = reviewInterval(source.visit(), Temporal.Now.instant(), getTimeZone());
			if (
				!review ||
				!interval ||
				!interval.day.equals(review.interval.day) ||
				source.visit().timeReview !== review.token
			)
				return false;
			review = { ...review, interval };
			start = interval;
			return true;
		},
		clearReview() {
			review = undefined;
		},
		/** Goes on with the reviewed entry in the dialog. */
		editReview(pause: number | null) {
			if (!review) return;
			start = { ...review.interval, breakMinutes: pause ?? 0 };
			review = undefined;
			shown.open = true;
		},
	};
}

export type TimeEntryDraft = ReturnType<typeof timeEntry>;
