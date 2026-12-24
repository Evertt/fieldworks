import ShoppingCartIcon from "@lucide/svelte/icons/shopping-cart";

import { defineModule } from "#lib/modules/define.ts";

import { purchasingActions, purchasingSubjects } from "./activity.ts";

export default defineModule({
	id: "purchasing",
	label: m.purchasing_title,
	description: m.purchasing_description,
	icon: ShoppingCartIcon,
	requires: ["materials"],
	nav: { after: "materials" },
	subjects: purchasingSubjects,
	actions: purchasingActions,
});
