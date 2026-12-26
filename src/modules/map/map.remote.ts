import { MAP_STYLE_URL } from "$app/env/private";
import * as v from "valibot";

import { placeSite as keepPlace } from "#lib/customers/server/index.ts";
import { currentDay } from "#lib/dates.ts";
import { date, recordId, wholeIn } from "#lib/schema.ts";
import { live, readAt } from "#lib/server/live.ts";

import { placeFields } from "./place.ts";
import { command, field, query } from "./remote-functions.ts";
import { visitsOn } from "./server/day.ts";
import { keepPosition, ownSharing, positions } from "./server/positions.ts";

/**
 * The map of `day` (`yyyy-mm-dd`): its visits, and for today also where the engineers last were.
 * `style` is the background's address (`MAP_STYLE_URL`), if there is one.
 */
export const getMap = query(date(), async (day) => {
	const readTime = readAt();
	const isToday = day.equals(currentDay());
	const [visits, engineers] = await Promise.all([visitsOn(day), isToday ? positions() : []]);
	return { visits, engineers, style: MAP_STYLE_URL ?? null, readAt: readTime };
});

/** When something the map shows last changed, sent again on each change. */
export const watchMap = query.live(() =>
	live(["order", "site", "customer", "engineer", "engineer_position"]),
);

/** Puts one of the tenant's sites on the map, or moves it. */
export const placeSite = command(
	v.object({ id: recordId(), version: wholeIn(), ...placeFields }),
	({ id, version, ...place }) => keepPlace(id, place, version),
);

/** Whether the signed-in engineer shares where they are. */
export const getSharing = field.query(ownSharing);

/** Where the signed-in engineer is, as they open their work; `null` stops sharing it. */
export const sharePosition = field.command(v.nullable(v.object(placeFields)), async (place) => {
	await keepPosition(place);
	await getSharing().refresh();
});
