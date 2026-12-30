import BusIcon from "@lucide/svelte/icons/bus";

import { defineModule } from "#lib/modules/define.ts";

import { tripSubjects } from "./activity.ts";

export default defineModule({
	id: "trips",
	label: m.trips_title,
	description: m.trips_module,
	icon: BusIcon,
	requires: ["schedule"],
	nav: { after: "schedule" },
	engineer: { label: m.trips_title, icon: BusIcon },
	subjects: tripSubjects,
});
