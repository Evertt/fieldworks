/** The settings page's: the places besides the warehouse that keep stock. Managers change them. */
import { asc } from "drizzle-orm";

import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { engineer } from "#lib/server/db/schema.ts";

import { placeSchema } from "../form/place-schema.ts";
import { forManagers } from "../remote-functions.ts";
import { places, savePlace } from "../server/places.ts";

export const getPlaceSettings = forManagers.query(async () => ({
	places: await places(),
	engineers: await db
		.select({ id: engineer.id, name: engineer.name })
		.from(engineer)
		.where(inTenant(engineer))
		.orderBy(asc(engineer.name)),
}));

/** Adds a place, or changes the one with its `id`. */
export const storePlace = forManagers.form(placeSchema, async (input) => {
	await savePlace(input);
	void getPlaceSettings().refresh();
});
