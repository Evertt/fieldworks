import FilePenIcon from "@lucide/svelte/icons/file-pen";

import { defineModule } from "#lib/modules/define.ts";

import { quotationSubjects } from "./activity.ts";

export default defineModule({
	id: "quotations",
	label: m.quotations_title,
	description: m.quotations_intro,
	icon: FilePenIcon,
	requires: ["materials"],
	orderTypes: ["repair"],
	nav: { after: "orders" },
	customer: { label: m.quotations_title, icon: FilePenIcon },
	subjects: quotationSubjects,
});
