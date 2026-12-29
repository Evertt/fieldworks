/**
 * A unit's component as its dialog on the unit's page submits it: its name, its article (none for
 * none, or while the tenant hasn't materials) and the checklist points that check it; with its id
 * when it's changed, and the unit's serial number when it's added. Isomorphic: the browser and the
 * server check it the same way.
 */
import * as v from "valibot";

import { hiddenInt, id, idList, optionalId, text } from "#lib/schema.ts";

import { COMPONENT_NAME_MAX } from "../model.ts";

export const componentSchema = v.object({
	version: v.optional(hiddenInt()),
	serialNumber: v.pipe(v.string(), v.nonEmpty()),
	/** Empty for a new component. */
	id: optionalId(),
	name: v.pipe(
		text(m.condition_component_name_required),
		v.maxLength(COMPONENT_NAME_MAX, (issue) =>
			m.condition_component_name_max({ max: issue.requirement }),
		),
	),
	materialId: v.optional(optionalId(), ""),
	checkpointIds: v.optional(v.pipe(v.array(id()), v.maxLength(200)), []),
	/** The component's own article and points that the dialog showed (`replaceShown()`). */
	shownMaterialIds: v.optional(idList(), ""),
	shownCheckpointIds: v.optional(idList(), ""),
});

/** A component that's removed. */
export const componentIdSchema = v.object({ id: id() });
