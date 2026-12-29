/** Hints for the engineer's material picker. Only asked about their own job in progress. */
import { defineCollector } from "#lib/extensions/define.ts";
import type { Runner } from "#lib/server/db/index.ts";

interface Rejection {
	equipmentId: number;
	templateItemId: number;
}

/** Checklists' rejected points on this order. The same point can check many different doors. */
export const rejectedPoints = defineCollector<{ orderId: number }, Rejection[]>(
	"materials.rejectedPoints",
	{ onError: "skip" },
);

export interface PartQuery {
	runner?: Runner;
	/** Without a point, a component link is useful only on a single-unit job. */
	singleUnit: number | undefined;
	points: readonly Rejection[];
}

export interface PartSuggestion {
	materialId: number;
	equipmentId: number;
	source: "component" | "repair" | "unit";
}

/** Materials checks which parts still exist and are in reach. */
export const suggestedParts = defineCollector<PartQuery, PartSuggestion[]>(
	"materials.suggestedParts",
	{
		onError: "skip",
	},
);
