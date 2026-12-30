import { MAP_STYLE_URL } from "$app/env/private";
import * as v from "valibot";

import { placeSite as keepPlace } from "#lib/customers/server/index.ts";
import { date, recordId, wholeIn } from "#lib/schema.ts";
import { live, readAt } from "#lib/server/live.ts";

import { placeFields } from "./place.ts";
import { command, forEngineers, query } from "./remote-functions.ts";
import { visitsOn } from "./server/day.ts";
import { chooseSharing, keepPosition, ownSharing, positions } from "./server/positions.ts";

/**
 * The map of `day` (`yyyy-mm-dd`): its visits. `style` is the background's address (`MAP_STYLE_URL`), if there is one.
 */
export const getMap = query(date(), async (day) => {
	const readTime = readAt();
	return { visits: await visitsOn(day), style: MAP_STYLE_URL ?? null, readAt: readTime };
});

/** When something the visits show last changed, sent again on each change. */
export const watchMap = query.live(() =>
	live(["order", "site", "customer", "engineer", "equipment"]),
);

/**
 * Where the engineers last were. A query of its own, as no device may keep the answer
 * (`#lib/never-kept.ts`).
 */
export const getPositions = query(async () => {
	const readTime = readAt();
	return { engineers: await positions(), readAt: readTime };
});

/** When an engineer's position last changed, or one of them. */
export const watchPositions = query.live(() => live(["engineer", "engineer_position"]));

/** Puts one of the tenant's sites on the map, or moves it. */
export const placeSite = command(
	v.object({ id: recordId(), version: wholeIn(), ...placeFields }),
	({ id, version, ...place }) => keepPlace(id, place, version),
);

/** Whether the signed-in engineer shares where they are. */
export const getSharing = forEngineers.query(ownSharing);

/** The signed-in engineer starts sharing where they are, or stops (`null`). */
export const setSharing = forEngineers.command(v.nullable(v.object(placeFields)), async (place) => {
	await chooseSharing(place);
	await getSharing().refresh();
});

/**
 * Where the signed-in engineer is, as they open their work: kept only while they share it. Tells a
 * page that didn't know yet that they stopped.
 */
export const sendPosition = forEngineers.command(v.object(placeFields), async (place) => {
	await keepPosition(place);
	await getSharing().refresh();
});
