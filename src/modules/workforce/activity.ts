/** How the activity log reads for the workforce module's records (see `#lib/activity/subjects.ts`). */
import { resolve } from "$app/paths";

// Only types from `#lib/activity/index.ts`: it imports the modules, and so this file, in turn.
import type { SubjectType } from "#lib/activity/index.ts";
import { formatMinutes, formatStoredDay, formatStoredMoment } from "#lib/i18n/index.ts";

const week = () => resolve("/(app)/(modules)/workforce");
const settings = () => resolve("/(app)/(modules)/workforce/settings");
const duration = (value: unknown) => formatMinutes(Number(value));

/** How an absence's state reads. */
export const absenceStates = {
	approved: m.workforce_approved,
	pending: m.workforce_pending,
	rejected: m.workforce_rejected,
	withdrawn: m.workforce_withdrawn,
};
const state = (value: unknown) =>
	absenceStates[value as keyof typeof absenceStates]?.() ?? String(value);

export const gapLabels = {
	break: m.workforce_gap_break,
	workshop: m.workforce_gap_workshop,
	parts: m.workforce_gap_parts,
	other: m.workforce_gap_other,
};

export const workforceSubjects = {
	workforce_option: {
		noun: m.workforce_option,
		href: settings,
		managersPage: true,
		fields: {
			paid: { label: m.workforce_paid },
			approval: { label: m.workforce_approval },
			active: { label: m.activity_field_active },
		},
	},
	workforce_contract: {
		noun: m.workforce_contract,
		href: settings,
		managersPage: true,
		fields: {
			weekly: { label: m.workforce_weekly, format: duration },
			allowance: { label: m.workforce_log_allowance, format: duration },
		},
	},
	workforce_time: {
		noun: m.workforce_other,
		href: week,
		fields: {
			engineerId: { ref: "engineer" },
			projectId: { label: m.workforce_project, ref: "workforce_option" },
			gap: {
				label: m.workforce_gap_kind,
				format: (value: unknown) => gapLabels[value as keyof typeof gapLabels]?.() ?? String(value),
			},
			day: { label: m.workforce_day, format: formatStoredDay },
			start: { label: m.workforce_start },
			end: { label: m.workforce_end },
			minutes: { label: m.workforce_work, format: duration },
			travel: { label: m.workforce_log_travel, format: duration },
			distance: { label: m.workforce_km },
			correctionMinutes: { label: m.workforce_log_correction, format: duration },
			description: { label: m.workforce_details },
		},
	},
	workforce_journey: {
		noun: m.workforce_actual,
		href: week,
		fields: {
			day: { label: m.workforce_day, format: formatStoredDay },
			minutes: { label: m.workforce_log_travel, format: duration },
			distance: { label: m.workforce_km },
			startedAt: { label: m.workforce_start, format: formatStoredMoment },
			endedAt: { label: m.workforce_end, format: formatStoredMoment },
			source: {
				label: m.workforce_source,
				format: (value: unknown) =>
					value === "skipped"
						? m.workforce_skipped()
						: value === "company"
							? m.workforce_company_travel()
							: m.workforce_manual(),
			},
		},
	},
	workforce_absence: {
		noun: m.workforce_log_absence,
		href: week,
		fields: {
			engineerId: { ref: "engineer" },
			typeId: { label: m.workforce_type, ref: "workforce_option" },
			start: { label: m.workforce_from, format: formatStoredDay },
			// Leave ends on its last day, sickness on the first day back.
			end: { label: m.workforce_log_end, format: formatStoredDay },
			minutes: { label: m.workforce_log_part, format: duration },
			paid: { label: m.workforce_paid },
			state: { label: m.activity_field_status, format: state },
			reason: { label: m.workforce_reason },
		},
	},
} satisfies Record<string, SubjectType>;
