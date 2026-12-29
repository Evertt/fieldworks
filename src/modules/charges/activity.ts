import { resolve } from "$app/paths";

import type { SubjectType } from "#lib/activity/index.ts";
import { formatCents } from "#lib/i18n/format.ts";
const amount = (value: unknown) => formatCents(Number(value));
export const chargeSubjects = {
	charge_settings: {
		noun: m.charges_title,
		href: () => resolve("/(app)/(modules)/charges/settings"),
		fields: {
			companyTravel: {
				label: m.charges_between,
				format: (value: unknown) => (value ? m.charges_hours_only() : m.charges_arriving()),
			},
			travel: { label: m.charges_travel, format: amount },
			distance: { label: m.charges_distance, format: amount },
			callOut: { label: m.charges_call_out, format: amount },
			extra: { label: m.charges_extra, format: amount },
		},
	},
} satisfies Record<string, SubjectType>;
