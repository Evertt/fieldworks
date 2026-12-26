import MapIcon from "@lucide/svelte/icons/map";

import { defineModule } from "#lib/modules/define.ts";

export default defineModule({
	id: "map",
	label: m.map_title,
	description: m.map_module_description,
	icon: MapIcon,
	nav: { after: "schedule" },
	// Announced when an engineer's position comes in, for the open map; never logged.
	liveTypes: ["engineer_position"],
});
