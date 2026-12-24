import * as v from "valibot";

import {
	cents,
	date,
	hiddenInt,
	id,
	optionalId,
	quantity,
	text,
	textMax,
	wholeIn,
} from "#lib/schema.ts";
import { signature } from "#lib/signature.ts";

import { kinds } from "./model.ts";

const percentage = () => wholeIn({ max: 100, message: m.quotations_invalid });
export const draft = v.object({
	previous: optionalId(),
	/** The version of `previous` the form was filled from (`refuseIfChanged()`); 0 for a new one. */
	version: hiddenInt(),
	customerId: id(),
	title: v.pipe(text(), textMax(200)),
	expires: date(),
	discount: percentage(),
	lines: v.pipe(
		v.array(
			v.object({
				kind: v.picklist(kinds),
				description: v.pipe(text(), textMax(200)),
				materialId: optionalId(),
				quantity: quantity({ above: true, max: 10000, message: m.quotations_invalid }),
				unitPrice: v.pipe(cents(), wholeIn({ max: 100000000, tooHigh: m.quotations_invalid })),
				vat: percentage(),
				optional: v.optional(v.boolean(), false),
			}),
		),
		v.minLength(1, m.quotations_invalid),
		v.maxLength(50, m.quotations_invalid),
	),
});
/** Sending an offer: its version and the customer's address, as they were shown. */
export const sending = v.object({ id: id(), version: hiddenInt(), address: v.string() });
export const decision = v.object({
	id: id(),
	answer: v.picklist(["accept", "decline"]),
	signer: v.pipe(text(), textMax(100)),
	signature: signature(),
	choices: v.optional(
		v.array(v.object({ include: v.optional(v.boolean(), false), index: hiddenInt({ max: 49 }) })),
		[],
	),
});
