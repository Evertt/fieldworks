/** How the activity log reads for the automations module's records (see `#lib/activity/subjects.ts`). */
import { resolve } from "$app/paths";

// Only types from `#lib/activity/index.ts`: it imports the modules, and so this file, in turn.
import type { Sentence, SubjectType } from "#lib/activity/index.ts";
import { formatOnOff } from "#lib/i18n/index.ts";

const settings = () => resolve("/(app)/(modules)/automations/settings");

export const automationActions = {
	/** An automation draws the office's attention to an order. */
	alerted: m.automations_activity_alerted,
} satisfies Record<string, Sentence>;

export const automationSubjects = {
	/** One of the tenant's own statuses. */
	progress_status: {
		restorable: true,
		noun: m.automations_activity_status,
		href: settings,
		managersPage: true,
		fields: {
			name: { label: m.automations_status_name },
			active: { label: m.automations_status_active, format: formatOnOff },
			engineers: { label: m.automations_status_engineers, format: formatOnOff },
			customers: { label: m.automations_status_customers, format: formatOnOff },
		},
	},
	automation: {
		restorable: true,
		noun: m.automations_activity_automation,
		href: settings,
		managersPage: true,
		fields: {
			name: { label: m.automations_field_name },
			enabled: { label: m.automations_field_enabled, format: formatOnOff },
			subject: { label: m.automations_field_subject },
			body: { label: m.automations_field_body },
			address: { label: m.automations_field_address },
		},
	},
	/** A status an order got, logged with its order as its parent; it's on the order's page. */
	order_progress: { noun: m.automations_activity_progress, onParentPage: true },
	/** What an automation did for an order: its alert, with its order as its parent. */
	automation_run: { noun: m.automations_activity_run, onParentPage: true },
} satisfies Record<string, SubjectType>;
