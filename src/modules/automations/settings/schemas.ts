/** The forms of the settings page: a status, and an automation. */
import * as v from "valibot";

import { orderPriorities, orderStatuses, orderTypes } from "#lib/models.ts";
import { id, numberIn, optionalId, optionalText, text, textMax } from "#lib/schema.ts";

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
export const statusSchema = v.object({ id: id(), ...statusFields });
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
		const [trigger, of] = value.split(":");
		return { trigger, of };
	}),
	v.variant(
		"trigger",
		[
			v.object({ trigger: v.literal("order"), of: v.picklist(orderStatuses) }),
			v.object({ trigger: v.literal("status"), of: id() }),
			v.object({ trigger: v.literal("date"), of: v.picklist(dateFields) }),
		],
		m.validation_choose_one,
	),
);

/** One of `options`, or `null` (the empty option) for all of them. */
const only = <const T extends readonly string[]>(options: T) =>
	v.pipe(
		v.union([v.literal(""), v.picklist(options)], m.validation_choose_one),
		v.transform((value) => value || null),
	);

const automationFields = {
	name: v.pipe(text(), textMax(80)),
	enabled: checkbox(),
	when,
	days: v.optional(numberIn({ max: MAX_DAYS, message: m.automations_days_invalid }), 0),
	direction: v.optional(v.picklist(["before", "after"]), "after"),
	onlyType: only(orderTypes),
	onlyPriority: only(orderPriorities),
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

type Fields = {
	toCustomer: boolean;
	toReporter: boolean;
	toEngineers: boolean;
	address: string | null;
	subject: string | null;
	body: string | null;
	setStatusId: number | null;
	alert: boolean;
};
const mails = (input: Fields) =>
	input.toCustomer || input.toReporter || input.toEngineers || !!input.address;

/** A mail needs its text, and an automation something to do. */
const whole = <Input extends Fields>() =>
	[
		v.forward(
			v.check<Input, () => string>(
				(input) => !mails(input) || !!input.subject,
				m.validation_required,
			),
			["subject"] as never,
		),
		v.forward(
			v.check<Input, () => string>((input) => !mails(input) || !!input.body, m.validation_required),
			["body"] as never,
		),
		v.check<Input, () => string>(
			(input) => mails(input) || !!input.setStatusId || input.alert,
			m.automations_nothing_to_do,
		),
	] as const;

const newFields = v.object(automationFields);
export type AutomationInput = v.InferOutput<typeof newFields>;
export const newAutomationSchema = v.pipe(newFields, ...whole<AutomationInput>());

const editedFields = v.object({ id: id(), ...automationFields });
export const automationSchema = v.pipe(
	editedFields,
	...whole<v.InferOutput<typeof editedFields>>(),
);
