/** The form of a place that keeps stock (an engineer's van, a second warehouse). */
import * as v from "valibot";

import { hiddenInt, optionalId, text, textMax } from "#lib/schema.ts";

export const placeSchema = v.object({
	version: v.optional(hiddenInt()),
	id: v.optional(optionalId(), ""),
	name: v.pipe(text(), textMax(60)),
	engineerId: optionalId(),
	active: v.optional(v.boolean(), false),
});

export type PlaceInput = v.InferOutput<typeof placeSchema>;
