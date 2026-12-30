/**
 * Valibot building blocks for remote form schemas. Form fields arrive as strings, so ids and
 * optional values are transformed here; number inputs (`.as("number")`) arrive as numbers.
 *
 * Messages are translated when validation runs (on the server in the request's language, in the
 * browser in the page's): pass a message function, e.g. `text(m.customers_name_required)`, never
 * its text (`m.customers_name_required()` at module scope would always be English).
 */
import * as v from "valibot";

import { isHundredths, MAX_QUANTITY, MAX_UNIT_PRICE } from "#lib/amounts.ts";
import { isDay } from "#lib/dates.ts";
import { formatCents, formatNumber } from "#lib/i18n/format.ts";

/**
 * A validation message: a message function (`m.…`) or one that builds the text, e.g.
 * `() => m.orders_quantity_max({ max })`. A plain string isn't translated; avoid it.
 */
export type Message = string | (() => string);

/** A required id, e.g. from a select. */
export const id = (message: Message = m.validation_choose_one) =>
	v.pipe(
		v.string(),
		v.nonEmpty(message),
		v.transform(Number),
		v.integer(message),
		v.minValue(1, message),
	);

/** One of `values`, or `null` for the empty option. */
export const optionalChoice = <T extends string>(values: readonly [T, ...T[]]) =>
	v.union(
		[
			v.pipe(
				v.literal(""),
				v.transform(() => null),
			),
			v.picklist(values, m.validation_choose_one),
		],
		m.validation_choose_one,
	);

/** An optional id; the empty option means "none". */
export const optionalId = (message: Message = m.validation_choose_one) =>
	v.union([
		v.pipe(
			v.literal(""),
			v.transform(() => null),
		),
		id(message),
	]);

/** Records' ids in one hidden field, comma-separated: `ids.join(",")`, empty for none. */
export const idList = () =>
	v.pipe(
		v.string(),
		v.regex(/^(?:[1-9]\d{0,14}(?:,[1-9]\d{0,14})*)?$/, m.common_error_generic),
		v.transform((ids) => (ids ? [...new Set(ids.split(",").map(Number))] : [])),
	);

/**
 * A record's id as a command or query takes it, a JSON number (a form's ids are strings: `id()`).
 * Its refusals are a 400, not a message to show: the page sends ids it was given.
 */
export const recordId = () => v.pipe(v.number(), v.integer(), v.minValue(1));

/** Which way a record moves in the tenant's order of them: one place up or down. */
export const moveDirection = () => v.picklist(["up", "down"]);

export type MoveDirection = v.InferOutput<ReturnType<typeof moveDirection>>;

/** Moving a record (`id`) one place up or down its list (`reorder()` on the server). */
export const moveSchema = v.object({ id: id(), direction: moveDirection() });

/** A customer's code, as a query or command takes it (e.g. from the customer page's URL). */
export const customerCode = () => v.pipe(v.string(), v.nonEmpty(), v.maxLength(64));

/** A required, trimmed text. */
export const text = (message: Message = m.validation_required) =>
	v.pipe(v.string(), v.trim(), v.nonEmpty(message));

/** At most `max` characters, for a text's pipe: `v.pipe(text(), textMax(80))`. */
export const textMax = (max: number) =>
	v.maxLength<string, number, (issue: v.MaxLengthIssue<string, number>) => string>(max, (issue) =>
		m.validation_text_max({ max: formatNumber(issue.requirement) }),
	);

/** An optional, trimmed text of at most `max` characters; `null` if it's left empty. */
export const optionalText = (max: number) =>
	v.pipe(
		v.string(),
		v.trim(),
		textMax(max),
		v.transform((value) => value || null),
	);

/** Like `optionalText()`, for a field a command may leave out: a missing one reads as empty. */
export const omittableText = (max: number) => v.optional(optionalText(max), "");

/** The day a valid date input stands for (checked only once there's a value). */
const day = () =>
	v.check((value: string) => value === "" || isDay(value), m.validation_date_invalid);

/** An optional text in a format (checked once there's a value); `null` if it's left empty. */
const optionalFormatted = (pattern: RegExp, message: () => string) =>
	v.pipe(
		v.string(),
		v.trim(),
		v.check((value) => value === "" || pattern.test(value), message),
		v.transform((value) => value || null),
	);

export const contactFields = {
	contactName: optionalText(120),
	contactPhone: optionalFormatted(/^\+?[\d\s().-]{6,20}$/, m.validation_phone_invalid),
	contactEmail: v.pipe(
		optionalFormatted(v.EMAIL_REGEX, m.validation_email_invalid),
		v.transform((value) => value?.toLowerCase() ?? null),
	),
};

/** An optional day from `<input type="date">`. */
export const optionalDate = () =>
	v.pipe(
		v.string(),
		day(),
		v.transform((value) => (value ? Temporal.PlainDate.from(value) : null)),
	);

/** An amount entered in euros (e.g. with `MoneyField`), stored in cents. */
export const cents = (required: Message = m.validation_amount_required) =>
	v.pipe(
		// An empty number input arrives as undefined; say so rather than "expected number".
		v.number(required),
		v.minValue(0, m.validation_not_negative),
		v.transform((euros) => Math.round(euros * 100)),
	);

/** What one of something costs, entered in euros, stored in cents: at most what a line can count. */
export const unitPrice = (required?: Message) =>
	v.pipe(
		cents(required),
		v.maxValue(MAX_UNIT_PRICE, () => m.validation_number_max({ max: formatCents(MAX_UNIT_PRICE) })),
	);

/** Clear an optional numeric field even when the form omits it. A default callback makes
 * Valibot run the transform for an absent key as well as an empty number input. */
export const optionalNumber = (schema: v.GenericSchema<number, number>) =>
	v.pipe(
		v.optional(schema, () => undefined),
		v.transform((value) => value ?? null),
	);

/** A required day from `<input type="date">`. */
export const date = (required: Message = m.validation_date_required) =>
	v.pipe(
		v.string(),
		v.nonEmpty(required),
		day(),
		v.transform((value) => Temporal.PlainDate.from(value)),
	);

/**
 * A required, trimmed text in a given format. The format is only checked once there's a value,
 * so an empty field gets just the "required" message.
 */
const formatted = (required: Message, pattern: RegExp, message: Message) =>
	v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty(required),
		v.check((value) => value === "" || pattern.test(value), message),
	);

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A time of day from `<input type="time">`, `HH:MM`. */
export const time = (required: Message = m.validation_time_required) =>
	formatted(required, timePattern, m.validation_time_invalid);

/** An optional time of day from `<input type="time">`, `HH:MM`; `null` if it's left empty. */
export const optionalTime = () =>
	v.pipe(
		v.string(),
		v.trim(),
		v.check((value) => value === "" || timePattern.test(value), m.validation_time_invalid),
		v.transform((value) => value || null),
	);

/** A required email address, stored in lower case. */
export const email = (
	required: Message = m.validation_email_required,
	invalid: Message = m.validation_email_invalid,
) => v.pipe(formatted(required, v.EMAIL_REGEX, invalid), v.toLowerCase());

/** A required phone number: digits with optional +, spaces, dots, dashes and brackets. */
export const phone = (required: Message = m.validation_phone_required) =>
	formatted(required, /^\+?[\d\s().-]{6,20}$/, m.validation_phone_invalid);

/** Where a number may be, and what to say when it isn't (a command's refusals need no message). */
export interface Bounds {
	/** The least it may be (0 if left out), or with `above`, what it must be more than. */
	min?: number;
	above?: boolean;
	/** The most it may be; no limit if left out. */
	max?: number;
	/** Said when it's missing or out of bounds, unless `tooLow` or `tooHigh` says otherwise. */
	message?: Message;
	tooLow?: Message;
	tooHigh?: Message;
}

/** A number from a number input (an empty one arrives as undefined) or a command, in bounds. */
export const numberIn = ({
	min = 0,
	above = false,
	max = Infinity,
	message,
	tooLow = message,
	tooHigh = message,
}: Bounds = {}) =>
	v.pipe(
		v.number(message),
		v.finite(message),
		above ? v.gtValue(min, tooLow) : v.minValue(min, tooLow),
		v.maxValue(max, tooHigh),
	);

/**
 * Like `numberIn()`, how much of something: to two decimals, as `lineAmount()` counts it, and at most
 * `MAX_QUANTITY`.
 */
export const quantity = (bounds: Bounds = {}) =>
	v.pipe(
		numberIn({
			max: MAX_QUANTITY,
			tooHigh: () => m.validation_number_max({ max: formatNumber(MAX_QUANTITY) }),
			...bounds,
		}),
		v.check(isHundredths, m.validation_two_decimals),
	);

/** Like `numberIn()`, a whole number; `fraction` is said for one that isn't. */
export const wholeIn = ({
	fraction,
	...bounds
}: Omit<Bounds, "above"> & { fraction?: Message } = {}) =>
	v.pipe(numberIn(bounds), v.integer(fraction ?? bounds.message));

/** A whole number from a hidden field, in bounds. */
export const hiddenInt = (bounds: Omit<Bounds, "above"> = {}) =>
	v.pipe(v.string(), v.transform(Number), wholeIn(bounds));

/** The years the app knows. */
export const yearBounds = { min: 2000, max: 2100 } as const;

/** A year, as a command takes it (from a hidden field: `hiddenInt(yearBounds)`). */
export const year = () => wholeIn(yearBounds);

/** The hours of labour on an order. */
export const laborHours = () =>
	quantity({ message: m.validation_hours_required, tooLow: m.validation_not_negative });
