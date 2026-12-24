/** When an automation is set off and what it does, in words and as the form's select has it. */
import { label } from "#lib/i18n/index.ts";

import { automationLabels } from "../labels.ts";
import type { getAutomationSettings } from "./settings.remote.ts";

type Settings = Awaited<ReturnType<typeof getAutomationSettings>>;
type Automation = Settings["automations"][number];

const statusName = (statuses: Settings["statuses"], id: number | null) =>
	statuses.find((status) => status.id === id)?.name ?? "";

/** Its value in the form's select, e.g. `status:12`. */
export const whenOf = ({ trigger, orderStatus, statusId, dateField }: Automation) =>
	`${trigger}:${orderStatus ?? statusId ?? dateField}`;

/** E.g. "Completed", or "2 days before the planned date". */
export function whenText(rule: Automation, statuses: Settings["statuses"]) {
	if (rule.orderStatus) return label("orderStatus", rule.orderStatus);
	if (!rule.dateField) return statusName(statuses, rule.statusId);
	const date = automationLabels.label("dateField", rule.dateField);
	const count = Math.abs(rule.days);
	if (!count) return m.automations_on_date({ date });
	const days = m.automations_count_days({ count });
	return rule.days < 0
		? m.automations_days_before({ days, date })
		: m.automations_days_after({ days, date });
}

/** E.g. "Mails the customer, engineers · Status: Waiting for parts". */
export function doesText(rule: Automation, statuses: Settings["statuses"]) {
	const people = [
		rule.toCustomer && m.automations_to_customer(),
		rule.toReporter && m.automations_to_reporter(),
		rule.toEngineers && m.automations_to_engineers(),
		rule.address,
	].filter(Boolean);
	return [
		people.length && m.automations_mails({ people: people.join(", ") }),
		rule.setStatusId && m.automations_gives({ name: statusName(statuses, rule.setStatusId) }),
		rule.alert && m.automations_field_alert(),
	]
		.filter(Boolean)
		.join(" · ");
}
