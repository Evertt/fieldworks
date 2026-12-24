import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";

import { defineModule } from "#lib/modules/define.ts";
export default defineModule({
	id: "workforce",
	label: m.workforce_title,
	description: m.workforce_description,
	icon: CalendarClockIcon,
	nav: { after: "engineers" },
	subjects: {
		workforce_option: { noun: m.workforce_option, fields: {} },
		workforce_contract: { noun: m.workforce_contract, fields: {} },
		workforce_time: { noun: m.workforce_other, fields: {} },
		workforce_absence: { noun: m.workforce_away, fields: {} },
	},
});
