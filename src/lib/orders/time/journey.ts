import type { ReturnTrip, TravelDay } from "./return.ts";

/** Only business locations have an id and coordinates. Home and other are private choices. */
interface JourneySite {
	id: number;
	name: string;
	address: string;
	pinned: boolean;
}

export interface Journey {
	day: Temporal.PlainDate;
	estimates?: boolean;
	travelPolicy?: "hours" | "order";
	sites: JourneySite[];
	meetingId: number | null;
	ambiguous: boolean;
	depots: { id: number; name: string; address: string }[];
	trip: { startDepotId: number | null; endDepotId: number | null } | null;
	previous: { name: string; site: JourneySite; likely: boolean } | null;
}

export type JourneyMatch = { from: { kind: "previous" | "depot"; id: number }; siteId: number };

export type Origin = "home" | "other" | "previous" | number;

export interface RouteChoice {
	origin?: Origin;
	siteId?: number;
	returnTo?: number | "other";
}

/** Never substitute the first stop for a meeting point on a multi-site order. */
export function meetingSite<T extends { id: number }>(sites: T[], chosen: number | null) {
	return chosen !== null
		? sites.find((site) => site.id === chosen)
		: sites.length === 1
			? sites[0]
			: undefined;
}

/** Resolve each side separately. Only an explicit return to the same base can reverse the leg. */
export function resolveJourney(
	journey: Journey,
	day: TravelDay | null,
	choice: RouteChoice,
	usualDepot: number | null,
	match?: JourneyMatch,
) {
	const { depots, trip, previous, sites } = journey;
	const depot = (id: number | null | undefined) => depots.find((place) => place.id === id);
	const destination = meetingSite(sites, choice.siteId ?? journey.meetingId);
	const point = match?.siteId === destination?.id ? match?.from : undefined;
	const observed =
		point?.kind === "depot"
			? depot(point.id)?.id
			: point && previous?.site.id === point.id
				? "previous"
				: undefined;
	const start = depot(trip?.startDepotId);
	const usual = !trip && !previous && day?.firstVisit ? depot(usualDepot) : undefined;
	const origin =
		choice.origin ?? observed ?? start?.id ?? (previous?.likely ? "previous" : usual?.id);
	const from =
		typeof origin === "number" ? depot(origin) : origin === "previous" ? previous?.site : undefined;
	const source =
		choice.origin !== undefined
			? "manual"
			: observed !== undefined
				? "phone"
				: start
					? "trip"
					: previous?.likely
						? "previous"
						: usual
							? "usual"
							: null;
	const end = depot(choice.returnTo === "other" ? null : (choice.returnTo ?? trip?.endDepotId));
	const route = end ? (origin === end.id ? "same" : "base") : undefined;
	return { origin, from, source, destination, end, route } as const;
}

/** A fresh journey can know about work recorded after the day plan was loaded. */
export function canUseUsual(journey: Journey | null, choice: RouteChoice) {
	return (
		!journey?.trip &&
		!journey?.previous &&
		choice.origin !== "other" &&
		choice.origin !== "previous" &&
		!choice.returnTo
	);
}

/** Preserve typed figures (including blank), only mirror compatible legs. */
export function revisedReturn(
	trip: ReturnTrip,
	updated: ReturnType<typeof resolveJourney>,
	choice: RouteChoice,
	suggestion: ReturnTrip,
) {
	const independent =
		updated.route === "base" ||
		choice.returnTo === "other" ||
		updated.origin === "previous" ||
		updated.origin === "other";
	return { ...trip, copy: suggestion.copy || (!independent && trip.copy) };
}
