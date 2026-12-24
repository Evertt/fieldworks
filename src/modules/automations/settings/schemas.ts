/** The forms of the settings page: a status, and an automation. */
import * as v from "valibot";

import { orderPriorities, orderStatuses, orderTypes } from "#lib/models.ts";
import { hiddenInt, id, wholeIn, optionalId, optionalText, text, textMax } from "#lib/schema.ts";

import { dateFields, MAX_DAYS, statusTones } from "../model.ts";
import { unknownVariables } from "../template.ts";

const checkbox = () => v.optional(v.boolean(), false);

const statusFields = {
	name: v.pipe(text(), textMax(60)),
	tone: v.picklist(statusTones, m.validation_choose_one),
	active: checkbox(),
	engineers: checkbox(),
	customers: checkbox(),
};

export const newStatusSchema = v.object(statusFields);
export const statusSchema = v.object({
	id: id(),
	version: v.optional(hiddenInt()),
	...statusFields,
});
export type StatusInput = v.InferOutput<typeof newStatusSchema>;

/** A mail's text, whose variables must be known. */
const template = (max: number) =>
	v.pipe(
		optionalText(max),
		v.check((value) => !value || !unknownVariables(value).length, m.automations_unknown_variable),
	);

/** What sets it off, from one select: `order:completed`, `status:12` or `date:scheduledFor`. */
const when = v.pipe(
	v.string(),
	v.transform((value) => {
		const [kind, of] = value.split(":");
		return { kind, of };
	}),
	v.variant(
		"kind",
		[
			v.object({ kind: v.literal("order"), of: v.picklist(orderStatuses) }),
			v.object({ kind: v.literal("status"), of: id() }),
			v.object({ kind: v.literal("date"), of: v.picklist(dateFields) }),
		],
		m.validation_choose_one,
	),
);

const automationFields = {
	name: v.pipe(text(), textMax(80)),
	enabled: checkbox(),
	when,
	days: v.optional(wholeIn({ max: MAX_DAYS, message: m.automations_days_invalid }), 0),
	direction: v.optional(v.picklist(["before", "after"]), "after"),
	onlyTypes: v.optional(v.array(v.picklist(orderTypes)), []),
	onlyPriorities: v.optional(v.array(v.picklist(orderPriorities)), []),
	customerIds: v.optional(v.array(id()), []),
	toCustomer: checkbox(),
	toReporter: checkbox(),
	toEngineers: checkbox(),
	address: v.pipe(
		v.string(),
		v.trim(),
		v.check((value) => !value || v.EMAIL_REGEX.test(value), m.validation_email_invalid),
		v.transform((value) => value.toLowerCase() || null),
	),
	subject: template(200),
	body: template(5000),
	setStatusId: optionalId(),
	alert: checkbox(),
};

const fields = v.object(automationFields);
export type AutomationInput = v.InferOutput<typeof fields>;

export const hasRecipients = (
	input: Pick<AutomationInput, "toCustomer" | "toReporter" | "toEngineers" | "address">,
) => input.toCustomer || input.toReporter || input.toEngineers || !!input.address;

/** A mail needs its text, and an automation something to do. */
export const newAutomationSchema = v.pipe(
	fields,
	v.forward(
		v.check((input) => !hasRecipients(input) || !!input.subject, m.validation_required),
		["subject"],
	),
	v.forward(
		v.check((input) => !hasRecipients(input) || !!input.body, m.validation_required),
		["body"],
	),
	v.check(
		(input) => hasRecipients(input) || !!input.setStatusId || input.alert,
		m.automations_nothing_to_do,
	),
);

export const automationSchema = v.intersect([
	newAutomationSchema,
	v.object({ id: id(), version: v.optional(hiddenInt()) }),
]);
