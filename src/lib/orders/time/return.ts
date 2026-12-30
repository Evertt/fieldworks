/** The engineer's itinerary for one day. An absent itinerary means unknown. */
export interface TravelDay {
	day: Temporal.PlainDate;
	/** Only a reliable next stop is named. A missing name alone cannot establish a single visit. */
	nextCustomer: string | null;
	firstVisit?: boolean;
	onlyVisit: boolean;
	previousVisit: boolean;
}

export interface ReturnTrip {
	on: boolean;
	/** While copying, only undefined fields follow the outward journey. A blank is null. */
	copy: boolean;
	minutes?: number | null;
	distance?: number | null;
}

/** A trip to base from a different origin must have its own figures. */
export function suggestReturn({
	decision,
	laterEntry,
	route,
	estimate,
	travelDay,
	usualRoundTrip,
}: {
	decision?: ReturnTrip;
	laterEntry?: boolean;
	route?: "same" | "base";
	estimate?: { minutes: number; distance: number };
	travelDay?: TravelDay | null;
	usualRoundTrip?: boolean;
}): ReturnTrip {
	if (decision) return decision;
	if (laterEntry) return { on: false, copy: false };
	if (route === "same") return { on: true, copy: !estimate, ...estimate };
	if (travelDay?.nextCustomer != null) return { on: false, copy: false };
	if (route === "base") return { on: true, copy: false, ...estimate };
	if (usualRoundTrip && travelDay?.onlyVisit && !travelDay.previousVisit)
		return { on: true, copy: true };
	return { on: false, copy: false };
}
