import FilePenIcon from "@lucide/svelte/icons/file-pen";

import { defineModule } from "#lib/modules/define.ts";
export default defineModule({
	id: "quotations",
	label: m.quotations_title,
	description: m.quotations_intro,
	icon: FilePenIcon,
	requires: ["materials"],
	orderTypes: ["repair"],
	nav: { after: "orders" },
	portal: { label: m.quotations_title, icon: FilePenIcon },
	subjects: { quotation: { noun: m.quotations_offer, fields: {} } },
});
