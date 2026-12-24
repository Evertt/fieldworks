/** How the activity log reads for the quotations module's records (see `#lib/activity/subjects.ts`). */
import { resolve } from "$app/paths";

// Only types from `#lib/activity/index.ts`: it imports the modules, and so this file, in turn.
import type { SubjectType } from "#lib/activity/index.ts";

import { loggedLine } from "./logged-line.ts";

export const quotationSubjects = {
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
} satisfies Record<string, SubjectType>;
