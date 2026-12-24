import CalculatorIcon from "@lucide/svelte/icons/calculator";

import { defineModule } from "#lib/modules/define.ts";

import { chargeSubjects } from "./activity.ts";
export default defineModule({
	id: "charges",
	label: m.charges_title,
	description: m.charges_intro,
	icon: CalculatorIcon,
	subjects: chargeSubjects,
});
