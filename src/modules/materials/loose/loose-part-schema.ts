/** The form of a part used on an order that isn't in the catalogue, in the office and the portal. */
import * as v from "valibot";

import {
	hiddenInt,
	id,
	optionalId,
	optionalNumber,
	text,
	textMax,
	unitPrice,
} from "#lib/schema.ts";

import { receiveFields } from "../form/material-schema.ts";
import { materialUnits } from "../model.ts";

export const loosePartSchema = v.object({
	orderId: id(),
	version: v.optional(hiddenInt()),
	/** The part to change; a new one without it. */
	id: v.optional(optionalId(), ""),
	name: v.pipe(text(m.materials_name_required), textMax(200)),
	quantity: receiveFields.quantity,
	unit: v.picklist(materialUnits, m.materials_unit_required),
	/** The office's alone: the engineer's form doesn't have it, and what it sends isn't read. */
	unitPrice: optionalNumber(unitPrice()),
});

export type LoosePartInput = v.InferOutput<typeof loosePartSchema>;
