/**
 * The parts on an order that aren't in the catalogue: the office's, with their prices, and the
 * engineer's of their own orders, without (they read them with `getFieldMaterials()`). What each may
 * change and when is `../server/loose-parts.ts`'s.
 */
import * as v from "valibot";

import { orderByNumber, orderCommitted } from "#lib/orders/server/index.ts";
import { hiddenInt, id } from "#lib/schema.ts";
import { order } from "#lib/server/db/schema.ts";

import { canTakeLines } from "../api/lines.server.ts";
import { forEngineers, form, query } from "../remote-functions.ts";
import { loosePartsOn, removeLoosePart, saveLoosePart } from "../server/loose-parts.ts";
import { loosePartSchema } from "./loose-part-schema.ts";

const removal = v.object({ id: id(), version: v.optional(hiddenInt()) });

/** The parts on the tenant's order `number`, and whether the office can change them still. */
export const getLooseParts = query(v.string(), async (number) => {
	const found = await orderByNumber(number, { id: order.id, status: order.status });
	return { parts: await loosePartsOn(found.id), canChange: canTakeLines(found.status) };
});

export const saveOfficePart = form(loosePartSchema, async (input) => {
	orderCommitted({ number: await saveLoosePart(input, "office") });
});

export const deleteOfficePart = form(removal, async (input) => {
	orderCommitted({ number: await removeLoosePart(input.id, input.version, "office") });
});

export const saveFieldPart = forEngineers.form(loosePartSchema, async (input) => {
	orderCommitted({ number: await saveLoosePart(input, "engineer") });
});

export const deleteFieldPart = forEngineers.form(removal, async (input) => {
	orderCommitted({ number: await removeLoosePart(input.id, input.version, "engineer") });
});
