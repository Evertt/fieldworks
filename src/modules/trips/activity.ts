/** How the activity log reads for the trips module's records (see `#lib/activity/subjects.ts`). */
import { resolve } from "$app/paths";

// Only types from `#lib/activity/index.ts`: it imports the modules, and so this file, in turn.
import type { SubjectType } from "#lib/activity/index.ts";

/** Trips and who offered to come are all on the module's one page. */
const trips = () => resolve("/(app)/(modules)/trips");

export const tripSubjects = {
	trip: { noun: m.trips_noun, href: trips, fields: { closed: { label: m.trips_closed } } },
	trip_offer: {
		noun: m.trips_offer_noun,
		href: trips,
		fields: { accepted: { label: m.trips_assigned } },
	},
} satisfies Record<string, SubjectType>;
