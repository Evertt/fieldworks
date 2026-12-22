import TruckIcon from "@lucide/svelte/icons/truck";

import { defineModule } from "#lib/modules/define.ts";

import { transportActions, transportSubjects } from "./activity.ts";

export default defineModule({
	id: "transport",
	label: m.transport_module_name,
	description: m.transport_module_description,
	icon: TruckIcon,
	subjects: transportSubjects,
	actions: transportActions,
	nav: { after: "dashboard" },
});
