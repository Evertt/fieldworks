import { resolve } from "$app/paths";
import FilePenIcon from "@lucide/svelte/icons/file-pen";

import { defineModule } from "#lib/modules/define.ts";

import { loggedLine } from "./logged-line.ts";

export default defineModule({
	id: "quotations",
	label: m.quotations_title,
	description: m.quotations_intro,
	icon: FilePenIcon,
	requires: ["materials"],
	orderTypes: ["repair"],
	nav: { after: "orders" },
	portal: { label: m.quotations_title, icon: FilePenIcon },
	subjects: {
		quotation: {
			noun: m.quotations_offer,
			href: ({ label }) => resolve("/(app)/(modules)/quotations/[number]", { number: label }),
			// Named when a save or a sending is refused because they changed.
			fields: {
				title: { label: m.activity_field_title },
				expires: { label: m.quotations_expires },
				discount: { label: m.quotations_adjust },
				// Only the lines that changed, as they were and are.
				lines: { label: m.quotations_lines, format: loggedLine, set: true },
				state: { label: m.quotations_state },
			},
		},
	},
});
