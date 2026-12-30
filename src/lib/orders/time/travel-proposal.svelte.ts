import { formatMinutes } from "#lib/i18n/index.ts";

import type { TimeEntry } from "../server/work-record.ts";
import { legEstimate, type EstimateJourney } from "./estimates.svelte.ts";
import {
	canUseUsual,
	revisedReturn,
	resolveJourney,
	type Journey,
	type JourneyMatch,
	type RouteChoice,
} from "./journey.ts";
import { suggestReturn, type ReturnTrip, type TravelDay } from "./return.ts";
import { hasEntryOn, sharedRide, travelLine } from "./time.ts";

/** What the page knows of the visit's travel. The office passes none of it, and types its own. */
export interface TravelSource {
	orderId: () => number;
	entries: () => readonly TimeEntry[];
	travelDay: () => TravelDay | null | undefined;
	loadJourney: () => (() => { current: Journey | undefined; error: unknown }) | undefined;
	estimateJourney: () => EstimateJourney | undefined;
	match: () => JourneyMatch | undefined;
	owner: () => string | null | undefined;
	office: () => boolean;
}

/** The entry the travel is for. */
interface Opened {
	start: () =>
		| {
				id?: number;
				day: Temporal.PlainDate;
				travelToMinutes?: number;
		  }
		| null
		| undefined;
	/** The day as the form has it now. */
	day: () => string | undefined;
	/** Changes with each opening, so an estimate for an earlier one can't fill this one. */
	opening: () => string;
	/** Whether the dialog is open. */
	open: () => boolean;
	/** Whether the entry is reviewed on the page instead. */
	reviewing: () => boolean;
}

/**
 * The travel of a time entry, there and back: what the plan, the route, earlier trips and the
 * engineer's usual return suggest, until they type or choose something else. The dialog and the
 * review before completion both show it.
 */
export class TravelProposal {
	// Set before any derived value is read, which TypeScript cannot tell.
	#source!: TravelSource;
	#entry!: Opened;

	constructor(source: TravelSource, entry: Opened) {
		this.#source = source;
		this.#entry = entry;
	}

	#start = $derived(this.#entry.start());
	#day = $derived(this.#entry.day());
	#isNew = $derived(!!this.#start && !this.#start.id);
	/** Only an engineer's own new entry gets suggestions. */
	#suggesting = $derived(this.#isNew && !this.#source.office());

	// Undefined accepts a proposal. Null is a deliberate blank.
	#typedMinutes = $state<number | null>();
	#typedDistance = $state<number | null>();
	#decision = $state.raw<ReturnTrip>();
	#sameBack = $state(false);
	/** The start, meeting point and end the engineer chose themselves. */
	choice = $state.raw<RouteChoice>({});

	// What this engineer keeps on the device.
	#own = $derived(this.#source.office() ? null : this.#source.owner());
	#usualKey = $derived(this.#own ? `usual-round-trip:${this.#own}` : null);
	#depotKey = $derived(this.#own ? `usual-depot:${this.#own}` : null);
	usualDepot = $state<number | null>(null);
	/** Whether they usually go back the way they came. */
	usualReturn = $state(false);

	itinerary = $derived.by(() => {
		const travelDay = this.#source.travelDay();
		return this.#suggesting && travelDay && travelDay.day.toString() === this.#day
			? travelDay
			: null;
	});
	#later = $derived(!!this.itinerary && hasEntryOn(this.itinerary.day, this.#source.entries()));

	#request = $derived.by(() => {
		const asked = this.#entry.open() || this.#entry.reviewing();
		if (!asked || !this.#depotKey || !this.#start || !this.#isNew) return;
		if (hasEntryOn(this.#start.day, this.#source.entries())) return;
		return this.#source.loadJourney()?.();
	});
	journey = $derived.by(() => {
		const candidate = this.#request?.current;
		return candidate && candidate.day.toString() === this.#day ? candidate : null;
	});
	/** Whether the journey still has to arrive, or couldn't. */
	unresolved = $derived(!this.journey && !!this.#source.loadJourney());
	route = $derived(
		this.journey
			? resolveJourney(
					this.journey,
					this.itinerary,
					this.choice,
					this.usualDepot,
					this.#source.match(),
				)
			: null,
	);
	#origin = $derived(this.route?.origin);

	// A colleague already registered a vehicle. Let the engineer choose their own
	// route or ride along before proposing a second vehicle's travel.
	#colleague = $derived(
		this.#suggesting && this.#day ? sharedRide(this.#source.entries(), this.#day) : undefined,
	);
	#shared = $derived(!!this.#colleague && !this.choice.origin && !this.choice.returnTo);
	/** The offer to ride along, in words. */
	ride = $derived(
		this.#colleague && this.#typedDistance == null
			? m.orders_time_ride({
					worker: this.#colleague.worker,
					time: formatMinutes(this.#colleague.travelToMinutes),
				})
			: undefined,
	);

	/** Whether there is a way back, and what was typed of it. */
	trip = $derived(
		this.#decision ??
			(this.#shared
				? { on: false, copy: false }
				: this.#suggestedReturn(this.choice, this.route?.route)),
	);

	// The estimates, for as far as both ends of a leg are known.
	#destination = $derived.by(() => {
		const owner = this.#source.owner();
		if (this.#shared || !owner || !this.journey?.estimates || !this.route?.destination) return;
		if (this.journey.ambiguous && !this.choice.siteId) return;
		return {
			orderId: this.#source.orderId(),
			owner,
			day: this.journey.day,
			siteId: this.route.destination.id,
		};
	});
	#toBase = $derived(
		this.route?.end?.id ??
			(this.trip.copy && typeof this.#origin === "number" && !this.choice.returnTo
				? this.#origin
				: undefined),
	);
	#there = legEstimate(
		"outbound",
		() => this.#entry.opening(),
		() => {
			const origin = this.#origin;
			if (!this.#destination || !this.route?.from) return;
			if (origin === "previous")
				return { ...this.#destination, origin, previousSiteId: this.route.from.id };
			if (typeof origin === "number") return { ...this.#destination, origin };
		},
		() => this.#source.estimateJourney(),
	);
	#home = legEstimate(
		"back",
		() => this.#entry.opening(),
		() =>
			this.#destination && this.trip.on && this.#toBase
				? { ...this.#destination, returnTo: this.#toBase }
				: undefined,
		() => this.#source.estimateJourney(),
	);

	/** Minutes from setting out to starting, by the buttons they pressed. */
	#clock = $derived(
		this.#isNew && this.#day === this.#start?.day.toString()
			? this.#start?.travelToMinutes
			: undefined,
	);
	/** Whether the engineer set out before they started. */
	departed = $derived(!!this.#clock);

	/** The way there: as typed, by the clock, or estimated. */
	outbound = $derived.by(() => {
		const typed = this.#typedDistance;
		const minutes =
			this.#typedMinutes !== undefined
				? this.#typedMinutes
				: this.#clock || this.#there.minutes || null;
		const distance = typed !== undefined ? typed : (this.#there.distance ?? null);
		// History can supply kilometres alone. A blank time on a suggested leg isn't a chosen zero.
		const suggested =
			this.#suggesting &&
			(this.departed ||
				!!this.#there.source ||
				(!!this.route?.from &&
					(this.choice.origin !== undefined || minutes !== null || distance !== null)));
		const estimated = this.#typedMinutes === undefined && !this.departed && !!this.#there.minutes;
		return {
			name: this.#origin === "previous" ? this.journey?.previous?.name : this.route?.from?.name,
			minutes,
			distance,
			minutesMissing: suggested && minutes === null,
			distanceMissing: suggested && distance === null,
			minutesHint: minutesHint(suggested && minutes === null, estimated),
			distanceHint: this.#distanceHint(this.#there, typed, false),
			/** Whether its time is an estimate. */
			estimated,
			byRoad: estimated || (typed === undefined && this.#there.source === "road"),
			distanceTyped: typed !== undefined,
			/** The server's key for the leg whose distance was typed. */
			manualKey: typed && typed > 0 ? this.#there.manualKey : undefined,
			setMinutes: this.#setMinutes,
			setDistance: this.#setDistance,
		};
	});

	/** The way back, which counts while `trip.on`: as typed, estimated, or the same as there. */
	back = $derived.by(() => {
		const { on, copy, minutes: typedMinutes, distance: typed } = this.trip;
		const there = this.outbound;
		const road = this.#sameBack ? undefined : this.#home;
		const minutes =
			typedMinutes !== undefined
				? typedMinutes
				: (road?.minutes ?? (copy && there.minutes ? there.minutes : null));
		const distance =
			typed !== undefined
				? typed
				: (road?.distance ?? (copy && there.distance ? there.distance : null));
		const suggested =
			this.#suggesting &&
			on &&
			(!!this.route?.end ||
				road?.distance !== undefined ||
				(copy && (!!there.minutes || !!there.distance)));
		const estimated = on && typedMinutes === undefined && !!road?.minutes;
		return {
			name: this.route?.end?.name,
			minutes,
			distance,
			minutesMissing: suggested && minutes === null,
			distanceMissing: suggested && distance === null,
			minutesHint: minutesHint(suggested && minutes === null, estimated),
			distanceHint: this.#distanceHint(road, typed, copy && there.distance !== null),
			estimated,
			byRoad: estimated || (on && typed === undefined && road?.source === "road"),
			distanceTyped: typed !== undefined,
			manualKey: on && typed && typed > 0 ? this.#home.manualKey : undefined,
			setMinutes: this.#setBackMinutes,
			setDistance: this.#setBackDistance,
		};
	});
	/** Whether the way back shows the figures of the way there. */
	copying = $derived.by(() => {
		const { copy, minutes, distance } = this.trip;
		const road = this.#sameBack ? undefined : this.#home;
		return (
			copy &&
			((minutes === undefined && !road?.minutes && !!this.outbound.minutes) ||
				(distance === undefined && road?.distance === undefined && !!this.outbound.distance))
		);
	});

	/** Whether anything shown needs the map's credit. */
	byRoad = $derived(this.outbound.byRoad || this.back.byRoad);
	/** Both legs' time and distance, in words. */
	line = $derived(
		travelLine(
			(this.outbound.minutes ?? 0) + (this.trip.on ? (this.back.minutes ?? 0) : 0),
			(this.outbound.distance ?? 0) + (this.trip.on ? (this.back.distance ?? 0) : 0),
		),
	);

	/** Whose travel it is: the order's, or the engineer's hours after a previous customer. */
	allocation = $derived.by(() => {
		const { journey, outbound } = this;
		if (!journey?.travelPolicy || !this.#origin) return;
		if (!outbound.minutes && !outbound.distance) return;
		if (this.#origin !== "previous" || !journey.previous) return { travelPolicy: "other" as const };
		const { travelPolicy } = journey;
		return {
			travelPolicy,
			previousSiteId: String(journey.previous.site.id),
			message: travelPolicy === "hours" ? m.orders_trip_hours() : m.orders_trip_order(),
		};
	});
	/** Where the way back ends, told only for a new entry of one's own. */
	declaredReturn = $derived(
		this.trip.on && this.#suggesting && (this.back.minutes || this.back.distance)
			? String(this.#toBase ?? "other")
			: undefined,
	);
	/** What a form sends besides the figures, by field. */
	hidden = $derived({
		travelPolicy: this.allocation?.travelPolicy,
		previousSiteId: this.allocation?.previousSiteId,
		manualTo: this.outbound.manualKey,
		manualBack: this.back.manualKey,
		declaredReturn: this.declaredReturn,
	});
	/** Why there's no way back, in words. */
	noReturn = $derived(
		this.itinerary?.nextCustomer
			? m.orders_time_next({ customer: this.itinerary.nextCustomer })
			: m.orders_time_no_return(),
	);
	/** The depots to choose from while an own entry with a way back is changed. */
	editingDepots = $derived(
		this.#entry.open() && this.#start?.id && !this.#source.office() && this.trip.on
			? this.#source.loadJourney()?.().current?.depots
			: undefined,
	);
	/** Whether to ask if they usually go back the way they came. */
	offersUsualReturn = $derived(
		!!this.#usualKey &&
			!!this.itinerary?.onlyVisit &&
			!this.#later &&
			canUseUsual(this.journey, this.choice),
	);

	/** Starts over for a new entry. */
	begin() {
		this.#sameBack = false;
		this.#typedMinutes = undefined;
		this.#typedDistance = undefined;
		this.#decision = undefined;
		this.choice = {};
		this.usualDepot = this.#depotKey ? Number(localStorage.getItem(this.#depotKey)) || null : null;
		this.usualReturn = !!this.#usualKey && localStorage.getItem(this.#usualKey) === "yes";
	}

	/** Shows the travel an entry has. */
	show(saved: TimeEntry) {
		this.#sameBack = false;
		this.#typedMinutes = saved.travelToMinutes || null;
		this.#typedDistance = saved.distanceTo || null;
		this.#decision = {
			on: !!(saved.travelBackMinutes || saved.distanceBack),
			copy: false,
			minutes: saved.travelBackMinutes || null,
			distance: saved.distanceBack || null,
		};
	}

	// Handlers, passed on as they are.

	#setMinutes = (value: number | null | undefined) => {
		this.#typedMinutes = value ?? null;
	};
	#setDistance = (value: number | null | undefined) => {
		this.#typedDistance = value ?? null;
		this.#there.typed();
	};
	#setBackMinutes = (value: number | null | undefined) => {
		this.#decision = { ...this.trip, minutes: value ?? null };
	};
	#setBackDistance = (value: number | null | undefined) => {
		this.#decision = { ...this.trip, distance: value ?? null };
		this.#home.typed();
	};

	choose = (next: RouteChoice) => {
		if (!this.journey) return;
		const updated = resolveJourney(
			this.journey,
			this.itinerary,
			next,
			this.usualDepot,
			this.#source.match(),
		);
		this.#sameBack = false;
		// A site correction keeps both legs. Only untouched figures can follow a changed route.
		const changedEnd = next.returnTo !== this.choice.returnTo;
		const changedRoute = changedEnd || updated.origin !== this.#origin;
		if (changedRoute && (this.#decision || (changedEnd && this.trip.on))) {
			const suggested = this.#suggestedReturn(next, updated.route);
			this.#decision = revisedReturn(this.trip, updated, next, suggested);
		}
		this.choice = next;
	};
	setReturn = (on: boolean) => {
		this.#decision = { ...this.trip, on };
	};
	copyBack = () => {
		this.#decision = { on: true, copy: true };
		this.#sameBack = true;
		this.#home.forget();
	};
	rideTogether = () => {
		if (!this.#colleague) return;
		this.#typedMinutes = this.#colleague.travelToMinutes;
		this.#typedDistance = 0;
		if (this.trip.minutes === undefined && this.trip.distance === undefined)
			this.#decision = { on: false, copy: false };
	};
	rememberDepot = (id: number | null) => {
		if (!this.#depotKey) return;
		this.usualDepot = id;
		if (id) localStorage.setItem(this.#depotKey, String(id));
		else localStorage.removeItem(this.#depotKey);
	};
	rememberReturn = (value: boolean) => {
		if (!this.#usualKey) return;
		this.#decision =
			value && this.trip.minutes === undefined && this.trip.distance === undefined
				? { on: true, copy: true }
				: this.trip;
		this.usualReturn = value;
		if (value) localStorage.setItem(this.#usualKey, "yes");
		else localStorage.removeItem(this.#usualKey);
	};

	#suggestedReturn(choice: RouteChoice, leg: "same" | "base" | undefined) {
		const known = !this.#source.loadJourney() || !!this.journey || !!this.#request?.error;
		return suggestReturn({
			laterEntry: this.#later,
			travelDay: this.itinerary,
			route: leg,
			usualRoundTrip: this.usualReturn && known && canUseUsual(this.journey, choice),
		});
	}

	/** Where a leg's kilometres come from. `leg` is missing while the way back copies the other. */
	#distanceHint(
		leg: ReturnType<typeof legEstimate> | undefined,
		typed: number | null | undefined,
		copied: boolean,
	) {
		if (typed !== undefined)
			return typed === null && this.journey?.estimates ? m.orders_route_unknown() : undefined;
		if (!leg) return;
		if (leg.distance === 0) return m.orders_route_short();
		if (leg.source === "history") return m.orders_route_history();
		if (leg.source === "road") return m.orders_route_estimate();
		if (leg.pending) return m.orders_route_loading();
		if (!copied && this.journey?.estimates) return m.orders_route_unknown();
	}
}

function minutesHint(missing: boolean, estimated: boolean) {
	if (missing) return m.orders_quick_missing_minutes();
	if (estimated) return m.orders_route_estimate();
}
