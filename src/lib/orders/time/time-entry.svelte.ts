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
import { TravelProposal, type TravelSource } from "./travel-proposal.svelte.ts";

/** What the dialog's fields start with: an entry's, or a new one's. */
type Start = Partial<Omit<TimeEntry, "day">> & { day: Temporal.PlainDate };

interface Source extends TravelSource {
	order: () => { engineerId: number | null; laborHours: number };
	visit: () => Visit;
}

/**
 * The time entry being registered or changed, in the time card's dialog or, for an engineer about to
 * complete the job, reviewed on the page (`beginReview()`). One at a time, with its travel.
 */
export class TimeEntryDraft {
	// Set before any derived value is read, which TypeScript cannot tell.
	#source!: Source;

	constructor(source: Source) {
		this.#source = source;
		this.travel = new TravelProposal(source, {
			start: () => this.start,
			day: () => this.#fields.day.value() ?? this.start?.day.toString(),
			opening: () => this.review?.opening ?? this.shown.key,
			open: () => this.shown.open,
			reviewing: () => !!this.review,
		});
	}

	start = $state.raw<Start | null>(null);
	shown = new ShownRecord(() => this.start);
	form = $derived(saveOrderTime.for(this.shown.key).preflight(timeSchema));
	#fields = $derived(this.form.fields);

	/** The order's labour now, and as it was when the dialog opened. */
	latest = $derived(labourBasis(this.#source.order().laborHours, this.#source.entries()));
	basis = $state.raw<ReturnType<typeof labourBasis>>();
	#previous = $state.raw<TimeEntry>();

	review = $state.raw<{
		opening: string;
		interval: NonNullable<ReturnType<typeof reviewInterval>>;
		token: string;
		labour: ReturnType<typeof labourBasis>;
	}>();

	travel: TravelProposal;

	/** The labour once this is saved; nothing while its times don't add up. */
	proposed = $derived.by(() => {
		const { start, basis } = this;
		const previous = this.#previous;
		const fields = this.#fields;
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
		const correctionMinutes = this.#source.office()
			? (fields.correctionMinutes.value() ?? 0)
			: (previous?.correctionMinutes ?? 0);
		if (workMinutes < 0 || workMinutes + extraMinutes + correctionMinutes < 0) return;
		return previewLabour(this.latest, previous, { workMinutes, extraMinutes, correctionMinutes });
	});

	#begin() {
		this.basis = this.latest;
		this.#previous = undefined;
		this.travel.begin();
	}

	add = () => {
		const { order, visit, entries } = this.#source;
		this.review = undefined;
		this.#begin();
		this.start = {
			engineerId: order().engineerId,
			...suggestEntry(visit(), entries(), Temporal.Now.instant(), getTimeZone()),
		};
		this.shown.open = true;
	};

	change(entry: TimeEntry) {
		this.review = undefined;
		this.basis = this.latest;
		this.#previous = entry;
		this.travel.show(entry);
		this.start = entry;
		this.shown.open = true;
	}

	/** Proposes the work since the start of the job, where one interval can say it. */
	beginReview() {
		const visit = this.#source.visit();
		const now = Temporal.Now.instant();
		if (this.shown.open || !visit.timeReview) return;
		if (hasEntryOn(currentDay(), this.#source.entries())) return;
		const interval = reviewInterval(visit, now, getTimeZone());
		if (!interval) return;
		this.#begin();
		this.start = interval;
		this.review = {
			opening: now.toString(),
			interval,
			token: visit.timeReview,
			labour: this.latest,
		};
	}

	/** Moves the end of the reviewed work to now. Answers whether it could. */
	untilNow() {
		const { review } = this;
		const visit = this.#source.visit();
		const interval = reviewInterval(visit, Temporal.Now.instant(), getTimeZone());
		if (!review || !interval?.day.equals(review.interval.day)) return false;
		if (visit.timeReview !== review.token) return false;
		this.review = { ...review, interval };
		this.start = interval;
		return true;
	}

	clearReview() {
		this.review = undefined;
	}

	/** Goes on with the reviewed entry in the dialog. */
	editReview(pause: number | null) {
		if (!this.review) return;
		this.start = { ...this.review.interval, breakMinutes: pause ?? 0 };
		this.review = undefined;
		this.shown.open = true;
	}
}
