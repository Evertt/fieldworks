import { hasRecipients, type AutomationInput } from "../settings/schemas.ts";
import type { automation } from "./schema.ts";

type Row = typeof automation.$inferSelect;
type When = AutomationInput["when"];
type Trigger =
	| Exclude<When, { kind: "date" }>
	| (Extract<When, { kind: "date" }> & { days: number });

/** Inactive draft text is editable, but never creates a delivery obligation. */
function actions(input: AutomationInput | Row) {
	const { alert, setStatusId, toCustomer, toEngineers, toReporter, address, subject, body } = input;
	const mail =
		hasRecipients(input) && subject && body
			? { toCustomer, toEngineers, toReporter, address, subject, body }
			: null;
	return { alert, setStatusId, mail };
}

export type Rule = { trigger: Trigger } & ReturnType<typeof actions>;

export function ruleFromForm(input: AutomationInput): Rule {
	const { when, direction, days } = input;
	return {
		trigger: when.kind === "date" ? { ...when, days: direction === "before" ? -days : days } : when,
		...actions(input),
	};
}

export function ruleFromRow(row: Row): Rule {
	const { trigger, orderStatus, statusId, dateField, days } = row;
	const action = actions(row);
	if (trigger === "order" && orderStatus)
		return { trigger: { kind: trigger, of: orderStatus }, ...action };
	if (trigger === "status" && statusId)
		return { trigger: { kind: trigger, of: statusId }, ...action };
	if (trigger === "date" && dateField)
		return { trigger: { kind: trigger, of: dateField, days }, ...action };
	throw new Error(m.automations_not_found());
}
