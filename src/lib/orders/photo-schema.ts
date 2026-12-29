import * as v from "valibot";

import { omittableText, optionalChoice, optionalId } from "#lib/schema.ts";

/** All optional for installed clients that only send the order id and file list. */
export const photoFields = {
	unitId: v.optional(optionalId(), ""),
	siteId: v.optional(optionalId(), ""),
	pointId: v.optional(optionalId(), ""),
	phase: v.optional(optionalChoice(["before", "after"] as const), ""),
	internal: v.optional(v.boolean(), false),
	caption: omittableText(180),
	owner: v.optional(v.string()),
};
const photoContext = v.object(photoFields);
export type PhotoContext = v.InferOutput<typeof photoContext>;
