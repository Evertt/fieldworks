/** When an automation is set off and what it does, in words and as the form's select has it. */
import { label } from "#lib/i18n/index.ts";

import { automationLabels } from "../labels.ts";
import type { AutomationInput } from "./schemas.ts";
import type { getAutomationSettings } from "./settings.remote.ts";

type Settings = Awaited<ReturnType<typeof getAutomationSettings>>;
type Automation = Settings["automations"][number];

const statusName = (statuses: Settings["statuses"], id: number) =>
	statuses.find((status) => status.id === id)?.name ?? "";

/** Its value in the form's select, e.g. `status:12`. */
export const whenOf = ({ kind, of }: AutomationInput["when"]) => `${kind}:${of}`;

/** E.g. "Completed", or "2 days before the planned date". */
export function whenText({ trigger }: Automation, statuses: Settings["statuses"]) {
	if (trigger.kind === "order") return label("orderStatus", trigger.of);
	if (trigger.kind === "status") return statusName(statuses, trigger.of);
	const date = automationLabels.label("dateField", trigger.of);
	const count = Math.abs(trigger.days);
	if (!count) return m.automations_on_date({ date });
	const days = m.automations_count_days({ count });
	return trigger.days < 0
		? m.automations_days_before({ days, date })
		: m.automations_days_after({ days, date });
}

/** E.g. "Mails the customer, engineers · Status: Waiting for parts". */
export function doesText(rule: Automation, statuses: Settings["statuses"]) {
	const people = [
		rule.mail?.toCustomer && m.automations_to_customer(),
		rule.mail?.toReporter && m.automations_to_reporter(),
		rule.mail?.toEngineers && m.automations_to_engineers(),
		rule.mail?.address,
	].filter(Boolean);
	return [
		people.length && m.automations_mails({ people: people.join(", ") }),
		rule.setStatusId && m.automations_gives({ name: statusName(statuses, rule.setStatusId) }),
		rule.alert && m.automations_field_alert(),
	]
		.filter(Boolean)
		.join(" · ");
}
