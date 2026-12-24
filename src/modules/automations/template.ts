/** The texts of an automation's mail, and what they can name. */

/** What a mail's text can name, written as `{{order}}`. */
export const variables = {
	order: m.automations_variable_order,
	customer: m.automations_variable_customer,
	contact: m.automations_variable_contact,
	description: m.automations_variable_description,
	status: m.automations_variable_status,
	note: m.automations_variable_note,
	date: m.automations_variable_date,
	time: m.automations_variable_time,
	engineer: m.automations_variable_engineer,
	company: m.automations_variable_company,
	link: m.automations_variable_link,
} satisfies Record<string, () => string>;
export type Variable = keyof typeof variables;

const slot = /\{\{\s*([^{}]*?)\s*\}\}/g;

/** The names in `text` that are no variable, as written. */
export const unknownVariables = (text: string) =>
	[...text.matchAll(slot)]
		.map(([, name]) => name)
		.filter((name) => !Object.hasOwn(variables, name));

/** `text` with its variables filled in; one without a value goes. */
export const fillIn = (text: string, values: Partial<Record<Variable, string>>) =>
	text.replace(slot, (_, name: Variable) => values[name] ?? "");
