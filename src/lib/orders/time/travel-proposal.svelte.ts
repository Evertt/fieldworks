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
export function travelProposal(source: TravelSource, entry: Opened) {
	const start = $derived(entry.start());
	const day = $derived(entry.day());
	const isNew = $derived(!!start && !start.id);
	/** Only an engineer's own new entry gets suggestions. */
	const suggesting = $derived(isNew && !source.office());

	// Undefined accepts a proposal. Null is a deliberate blank.
	let typedMinutes = $state<number | null>();
	let typedDistance = $state<number | null>();
	let decision = $state.raw<ReturnTrip>();
	let sameBack = $state(false);
	let choice = $state.raw<RouteChoice>({});

	// What this engineer keeps on the device.
	const own = $derived(source.office() ? null : source.owner());
	const usualKey = $derived(own ? `usual-round-trip:${own}` : null);
	const depotKey = $derived(own ? `usual-depot:${own}` : null);
	let usual = $state(false);
	let usualDepot = $state<number | null>(null);

	const itinerary = $derived.by(() => {
		const travelDay = source.travelDay();
		return suggesting && travelDay && travelDay.day.toString() === day ? travelDay : null;
	});
	const later = $derived(!!itinerary && hasEntryOn(itinerary.day, source.entries()));

	const request = $derived(
		(entry.open() || entry.reviewing()) &&
			depotKey &&
			start &&
			!start.id &&
			!hasEntryOn(start.day, source.entries())
			? source.loadJourney()?.()
			: null,
	);
	const journey = $derived.by(() => {
		const candidate = request?.current;
		return candidate && candidate.day.toString() === day ? candidate : null;
	});
	const route = $derived(
		journey ? resolveJourney(journey, itinerary, choice, usualDepot, source.match()) : null,
	);
	const origin = $derived(route?.origin);

	function suggestedReturn(next: RouteChoice, leg: "same" | "base" | undefined) {
		return suggestReturn({
			laterEntry: later,
			travelDay: itinerary,
			route: leg,
			usualRoundTrip:
				usual &&
				(!source.loadJourney() || !!journey || !!request?.error) &&
				canUseUsual(journey, next),
		});
	}

	// A colleague already registered a vehicle. Let the engineer choose their own
	// route or ride along before proposing a second vehicle's travel.
	const ride = $derived(suggesting && day ? sharedRide(source.entries(), day) : undefined);
	const shared = $derived(!!ride && !choice.origin && !choice.returnTo);
	const trip = $derived(
		decision ?? (shared ? { on: false, copy: false } : suggestedReturn(choice, route?.route)),
	);

	// The estimates, for as far as both ends of a leg are known.
	const destination = $derived.by(() => {
		const owner = source.owner();
		return !shared &&
			journey?.estimates &&
			owner &&
			route?.destination &&
			(!journey.ambiguous || choice.siteId)
			? { orderId: source.orderId(), owner, day: journey.day, siteId: route.destination.id }
			: undefined;
	});
	const toBase = $derived(
		route?.end?.id ??
			(trip.copy && typeof origin === "number" && !choice.returnTo ? origin : undefined),
	);
	const there = legEstimate(
		"outbound",
		entry.opening,
		() => {
			if (!destination || !route?.from) return;
			if (origin === "previous") return { ...destination, origin, previousSiteId: route.from.id };
			if (typeof origin === "number") return { ...destination, origin };
		},
		source.estimateJourney,
	);
	const home = legEstimate(
		"back",
		entry.opening,
		() => (destination && trip.on && toBase ? { ...destination, returnTo: toBase } : undefined),
		source.estimateJourney,
	);

	// There: as typed, by the clock of setting out and starting, or estimated.
	const clock = $derived(
		isNew && day === start?.day.toString() ? start?.travelToMinutes : undefined,
	);
	const outward = $derived(
		typedMinutes !== undefined ? typedMinutes : clock || there.minutes || null,
	);
	const distance = $derived(typedDistance !== undefined ? typedDistance : (there.distance ?? null));

	// Back: as typed, estimated, or the same as there.
	const estimatedBack = $derived(sameBack ? undefined : home.minutes);
	const estimatedDistance = $derived(sameBack ? undefined : home.distance);
	const back = $derived(
		trip.minutes !== undefined
			? trip.minutes
			: (estimatedBack ?? (trip.copy && outward ? outward : null)),
	);
	const distanceBack = $derived(
		trip.distance !== undefined
			? trip.distance
			: (estimatedDistance ?? (trip.copy && distance ? distance : null)),
	);
	const copying = $derived(
		trip.copy &&
			((trip.minutes === undefined && !estimatedBack && !!outward) ||
				(trip.distance === undefined && estimatedDistance === undefined && !!distance)),
	);

	/** Whose travel it is: the order's, or the engineer's hours after a previous customer. */
	const allocation = $derived.by(() => {
		if (start?.id || !journey?.travelPolicy || !origin || (!outward && !distance)) return;
		if (origin === "previous" && journey.previous) {
			const travelPolicy = journey.travelPolicy;
			return {
				travelPolicy,
				previousSiteId: String(journey.previous.site.id),
				message: travelPolicy === "hours" ? m.orders_trip_hours() : m.orders_trip_order(),
			};
		}
		return { travelPolicy: "other" as const };
	});

	const roadTime = $derived(typedMinutes === undefined && !clock && !!there.minutes);
	const roadBack = $derived(trip.on && trip.minutes === undefined && !!estimatedBack);
	const byRoad = $derived(
		roadTime ||
			roadBack ||
			(typedDistance === undefined && there.source === "road") ||
			(trip.on && !sameBack && trip.distance === undefined && home.source === "road"),
	);
	function distanceHint(leg: typeof there, entered: number | null | undefined, copied: boolean) {
		if (entered !== undefined)
			return entered === null && journey?.estimates ? m.orders_route_unknown() : undefined;
		if (leg === home && sameBack) return;
		if (leg.distance === 0) return m.orders_route_short();
		if (leg.source === "history") return m.orders_route_history();
		if (leg.source === "road") return m.orders_route_estimate();
		if (leg.pending) return m.orders_route_loading();
		if (!copied && journey?.estimates) return m.orders_route_unknown();
	}

	// History can supply kilometres alone. A blank time on a suggested leg isn't a chosen zero.
	const suggestedTo = $derived(
		suggesting &&
			(!!clock ||
				!!there.source ||
				(!!route?.from && (choice.origin !== undefined || outward !== null || distance !== null))),
	);
	const suggestedBack = $derived(
		suggesting &&
			trip.on &&
			(!!route?.end || estimatedDistance !== undefined || (trip.copy && (!!outward || !!distance))),
	);
	function minutesHint(missing: boolean, estimated: boolean) {
		if (missing) return m.orders_quick_missing_minutes();
		if (estimated) return m.orders_route_estimate();
	}

	return {
		/** The way there. */
		outbound: {
			get name() {
				return origin === "previous" ? journey?.previous?.name : route?.from?.name;
			},
			get minutes() {
				return outward;
			},
			get distance() {
				return distance;
			},
			get minutesMissing() {
				return suggestedTo && outward === null;
			},
			get distanceMissing() {
				return suggestedTo && distance === null;
			},
			get minutesHint() {
				return minutesHint(suggestedTo && outward === null, roadTime);
			},
			get distanceHint() {
				return distanceHint(there, typedDistance, false);
			},
			/** Whether its time is an estimate. */
			get estimated() {
				return roadTime;
			},
			get distanceTyped() {
				return typedDistance !== undefined;
			},
			/** The server's key for the leg whose distance was typed. */
			get manualKey() {
				return typedDistance && typedDistance > 0 ? there.manualKey : undefined;
			},
			setMinutes(value: number | null | undefined) {
				typedMinutes = value ?? null;
			},
			setDistance(value: number | null | undefined) {
				typedDistance = value ?? null;
				there.typed();
			},
		},
		/** The way back, which counts while `trip.on`. */
		back: {
			get name() {
				return route?.end?.name;
			},
			get minutes() {
				return back;
			},
			get distance() {
				return distanceBack;
			},
			get minutesMissing() {
				return suggestedBack && back === null;
			},
			get distanceMissing() {
				return suggestedBack && distanceBack === null;
			},
			get minutesHint() {
				return minutesHint(suggestedBack && back === null, roadBack);
			},
			get distanceHint() {
				return distanceHint(home, trip.distance, trip.copy && distance !== null);
			},
			get estimated() {
				return roadBack;
			},
			get distanceTyped() {
				return trip.distance !== undefined;
			},
			get manualKey() {
				return trip.on && trip.distance && trip.distance > 0 ? home.manualKey : undefined;
			},
			setMinutes(value: number | null | undefined) {
				decision = { ...trip, minutes: value ?? null };
			},
			setDistance(value: number | null | undefined) {
				decision = { ...trip, distance: value ?? null };
				home.typed();
			},
		},
		get trip() {
			return trip;
		},
		get journey() {
			return journey;
		},
		/** Whether the journey still has to arrive, or couldn't. */
		get unresolved() {
			return !journey && !!source.loadJourney();
		},
		get route() {
			return route;
		},
		get itinerary() {
			return itinerary;
		},
		get choice() {
			return choice;
		},
		get allocation() {
			return allocation;
		},
		/** Whether the engineer set out before they started. */
		get departed() {
			return !!clock;
		},
		/** Whether the way back shows the figures of the way there. */
		get copying() {
			return copying;
		},
		/** Whether anything shown needs the map's credit. */
		get byRoad() {
			return byRoad;
		},
		/** Both legs' time and distance, in words. */
		get line() {
			return travelLine(
				(outward ?? 0) + (trip.on ? (back ?? 0) : 0),
				(distance ?? 0) + (trip.on ? (distanceBack ?? 0) : 0),
			);
		},
		/** Where the way back ends, told only for a new entry of one's own. */
		get declaredReturn() {
			return trip.on && suggesting && (back || distanceBack)
				? String(toBase ?? "other")
				: undefined;
		},
		/** The depots to choose from while an own entry with a way back is changed. */
		get editingDepots() {
			return entry.open() && start?.id && !source.office() && trip.on
				? source.loadJourney()?.().current?.depots
				: undefined;
		},
		choose(next: RouteChoice) {
			if (!journey) return;
			const updated = resolveJourney(journey, itinerary, next, usualDepot, source.match());
			sameBack = false;
			// A site correction keeps both legs. Only untouched figures can follow a changed route.
			const changedEnd = next.returnTo !== choice.returnTo;
			if (changedEnd || updated.origin !== route?.origin) {
				const suggested = suggestedReturn(next, updated.route);
				if (decision || (changedEnd && trip.on)) {
					decision = revisedReturn(trip, updated, next, suggested);
				}
			}
			choice = next;
		},
		setReturn(on: boolean) {
			decision = { ...trip, on };
		},
		copyBack() {
			decision = { on: true, copy: true };
			sameBack = true;
			home.forget();
		},

		/** A colleague's vehicle to ride along in, with what the button says. */
		get ride() {
			return ride && typedDistance == null
				? m.orders_time_ride({ worker: ride.worker, time: formatMinutes(ride.travelToMinutes) })
				: undefined;
		},
		rideTogether() {
			if (!ride) return;
			typedMinutes = ride.travelToMinutes;
			typedDistance = 0;
			if (trip.minutes === undefined && trip.distance === undefined)
				decision = { on: false, copy: false };
		},

		usualDepot: {
			get id() {
				return usualDepot;
			},
			remember(id: number | null) {
				if (!depotKey) return;
				usualDepot = id;
				if (id) localStorage.setItem(depotKey, String(id));
				else localStorage.removeItem(depotKey);
			},
		},
		/** Going back the way they came, as this engineer's habit. */
		usualReturn: {
			get offered() {
				return !!usualKey && !!itinerary?.onlyVisit && !later && canUseUsual(journey, choice);
			},
			get on() {
				return usual;
			},
			remember(value: boolean) {
				if (!usualKey) return;
				decision =
					value && trip.minutes === undefined && trip.distance === undefined
						? { on: true, copy: true }
						: trip;
				usual = value;
				if (value) localStorage.setItem(usualKey, "yes");
				else localStorage.removeItem(usualKey);
			},
		},

		/** Starts over for a new entry. */
		begin() {
			sameBack = false;
			typedMinutes = undefined;
			typedDistance = undefined;
			decision = undefined;
			choice = {};
			usualDepot = depotKey ? Number(localStorage.getItem(depotKey)) || null : null;
			usual = !!usualKey && localStorage.getItem(usualKey) === "yes";
		},
		/** Shows the travel an entry has. */
		show(saved: TimeEntry) {
			sameBack = false;
			typedDistance = saved.distanceTo || null;
			typedMinutes = saved.travelToMinutes || null;
			decision = {
				on: !!(saved.travelBackMinutes || saved.distanceBack),
				copy: false,
				minutes: saved.travelBackMinutes || null,
				distance: saved.distanceBack || null,
			};
		},
	};
}
