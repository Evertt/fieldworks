/** How the activity log reads for the partners module's records (see `#lib/activity/subjects.ts`). */
import { resolve } from "$app/paths";

// Only types from `#lib/activity/index.ts`: it imports the modules, and so this file, in turn.
import type { SubjectType } from "#lib/activity/index.ts";

import { partnerLabels } from "./labels.ts";

export const partnerSubjects = {
	partnership: {
		noun: m.partnerships_company,
		href: () => resolve("/(app)/(modules)/partners/settings"),
		managersPage: true,
		fields: {
			state: {
				label: m.activity_field_status,
				format: (value) => partnerLabels.labelOrValue("partnership", String(value)),
			},
		},
	},
} satisfies Record<string, SubjectType>;
