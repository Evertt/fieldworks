import BusIcon from "@lucide/svelte/icons/bus";

import { defineModule } from "#lib/modules/define.ts";
export default defineModule({
	id: "trips",
	label: m.trips_title,
	description: m.trips_module,
	icon: BusIcon,
	requires: ["schedule"],
	nav: { after: "schedule" },
	subjects: {
		trip: { noun: m.trips_noun, fields: {} },
		trip_offer: { noun: m.trips_offer_noun, fields: {} },
	},
});
