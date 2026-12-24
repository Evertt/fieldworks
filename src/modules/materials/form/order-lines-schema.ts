/**
 * An order's material lines, as the order form's part (`form-parts/orders.form.ts`) and the engineer
 * portal submit them: a material and a quantity each. Isomorphic: the browser and the server check
 * them the same way.
 */
import * as v from "valibot";

import { id, optionalId, quantity } from "#lib/schema.ts";

/**
 * An order's material lines, for the order form and the engineer portal: a material and a
 * quantity each. Pieces are only counted whole; saving checks that against the material's unit.
 */
export const orderLines = () =>
	v.optional(
		v.array(
			v.object({
				/** The line of the order it was, which keeps its price; none for a new one. */
				id: v.optional(optionalId()),
				materialId: id(m.materials_line_material_required),
				/** The place it's taken from; the warehouse if none. */
				locationId: v.optional(optionalId(), ""),
				quantity: quantity({
					above: true,
					message: m.validation_quantity_required,
					tooLow: m.validation_more_than_zero,
				}),
			}),
		),
		[],
	);
