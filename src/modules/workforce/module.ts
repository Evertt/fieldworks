import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";

import { defineModule } from "#lib/modules/define.ts";

import { workforceSubjects } from "./activity.ts";

export default defineModule({
	id: "workforce",
	label: m.workforce_title,
	description: m.workforce_description,
	icon: CalendarClockIcon,
	nav: { after: "engineers" },
	engineer: { label: m.workforce_tab, icon: CalendarClockIcon },
	subjects: workforceSubjects,
});
