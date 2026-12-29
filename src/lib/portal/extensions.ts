/**
 * The engineer portal's extension points: where modules add to its pages (see
 * `#lib/extensions/define.ts`). The portal is core for now; its points move to its module's
 * `api/extensions.ts` when it becomes one.
 */
import { defineCollector, defineSlot } from "#lib/extensions/define.ts";

/** Above the engineer's list of their work ("My work"), their home page. */
export const home = defineSlot<Record<string, never>>("portal.home");

export interface FollowUpDraft {
	description: string;
	unitId?: number;
	pointId?: number;
	/** A suggestion keeps its submission key across retries within one visit. */
	request?: { clientKey: string; oncreated: (number?: string) => void };
}

/**
 * Cards on an engineer's page of one of their orders, after its hours. The components load their
 * own data through their module's remote functions (made for engineers, `moduleRemote(id,
 * "engineer")`), which check it's the engineer's order, and what they may do with it
 * (`fieldActions()`). A card calls `changed()` when it changes what the order may do, e.g. once a
 * checklist is completed, so the page's forms drop a refusal that's outdated by it.
 */
export const order = defineSlot<{
	number: string;
	id: number;
	changed: () => void;
	onfollowup?: (draft: FollowUpDraft) => void;
}>("portal.order");

/** Order of the signed-in engineer's visits, within one local day. Defaults to appointment time. */
export const visitSequence = defineCollector<
	number[],
	{ orderId: number; day: Temporal.PlainDate; position: number }[]
>("portal.visitSequence", { onError: "fail" });

/**
 * The signed-in engineer's assigned trip on this day. Null means no assignment.
 * An assigned middle stop has neither depot, even if the trip has both.
 */
export const routeEndpoints = defineCollector<
	{ orderId: number; day: Temporal.PlainDate },
	{ startDepotId: number | null; endDepotId: number | null } | null
>("portal.routeEndpoints", { onError: "skip" });

/** Dated rejections, newest first, linked to the engineer's Earlier work for this customer. */
export const arrivalFinding = defineCollector<
	{ orderId: number; unitIds: number[]; limit: number },
	{ unitId: number; number: string; completedAt: Temporal.Instant; text: string }[]
>("portal.arrivalFinding", { onError: "skip" });
