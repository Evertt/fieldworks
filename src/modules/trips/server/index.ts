import { and } from "drizzle-orm";

import { accessRules } from "#lib/access/extensions.ts";
import { reservations } from "#lib/engineers/extensions.ts";
import { notificationRules } from "#lib/notifications/extensions.ts";
import { rows } from "#lib/server/access/rules.ts";
import { engineersOwn } from "#lib/server/auth/index.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { entryAbout } from "#lib/server/notifications/rules.ts";
import { routeEndpoints } from "#lib/shells/engineer/extensions.ts";

import { assignedDepots } from "./depots.ts";
import { crewReservations } from "./reservations.ts";
import { trip, tripOffer } from "./schema.ts";

export default defineServerModule("trips", [
	contribute(reservations, crewReservations),
	contribute(routeEndpoints, assignedDepots),
	contribute(accessRules, () => ({
		trip: rows(trip, trip.id, { office: true, engineer: true }),
		trip_offer: rows(tripOffer, tripOffer.id, {
			office: true,
			engineer: () => engineersOwn(tripOffer.engineerId),
		}),
	})),
	contribute(notificationRules, () => [
		{
			id: "trips.open",
			audience: "engineer",
			category: "planned",
			where: () => entryAbout("trip", ["created"]),
		},
		{
			id: "trips.crew",
			audience: "engineer",
			category: "assigned",
			where: ({ engineer }) => and(entryAbout("trip_offer", ["accepted"]), engineer!.ownPart)!,
		},
		{
			id: "trips.offers",
			audience: "office",
			category: "field",
			where: () => entryAbout("trip_offer", ["created"]),
		},
	]),
]);
