import * as v from "valibot";

import { hiddenInt, id, numberIn, optionalId, text, textMax } from "#lib/schema.ts";
import { depotSettings, removeDepot, saveDepot } from "#lib/server/depots.ts";
import { forManagers } from "#lib/server/remote-functions.ts";

export const getDepotSettings = forManagers.query(() => depotSettings());

const depotSchema = v.object({
	id: optionalId(),
	version: hiddenInt(),
	name: v.pipe(text(), textMax(80)),
	address: v.pipe(text(), textMax(250)),
	latitude: numberIn({ min: -90, max: 90, message: m.settings_depot_latitude_invalid }),
	longitude: numberIn({ min: -180, max: 180, message: m.settings_depot_longitude_invalid }),
	confirmed: v.pipe(
		v.optional(v.boolean(), false),
		v.check((confirmed) => confirmed, m.settings_depot_confirmation_required),
	),
});

export const setDepot = forManagers.form(
	depotSchema,
	async ({ id, version, name, address, latitude, longitude }) => {
		await saveDepot(id, version, { name, address, latitude, longitude });
		void getDepotSettings().refresh();
	},
);

export const deleteDepot = forManagers.form(v.object({ id: id() }), async ({ id }) => {
	const result = await removeDepot(id);
	void getDepotSettings().refresh();
	return result;
});
