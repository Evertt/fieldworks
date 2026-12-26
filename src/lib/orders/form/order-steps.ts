/**
 * The steps of a new order on a phone (`order-steps.svelte`): each asks only what can be answered by
 * then, so the customer comes before their units, and the units before the engineer who fits them.
 */
export const orderSteps = ["contact", "order", "work", "extra"] as const;
export type OrderStep = (typeof orderSteps)[number];

/** The step each of the form's fields is in; the modules' parts and the rest are in the last. */
const stepOf: Record<string, OrderStep> = {
	customerId: "contact",
	siteId: "contact",
	contactName: "contact",
	contactPhone: "contact",
	contactEmail: "contact",
	type: "order",
	status: "order",
	priority: "order",
	scheduledFor: "order",
	scheduledTime: "order",
	scheduledUntil: "order",
	untilTime: "order",
	customerReference: "order",
	description: "work",
	equipmentIds: "work",
};

/** The number (from 1) of the first step with one of the refused fields, by their paths. */
export function firstRefusedStep(paths: readonly (readonly (string | number)[])[]) {
	const steps = paths
		.filter((path) => path.length)
		.map(([field]) => orderSteps.indexOf(stepOf[field] ?? "extra") + 1);
	return steps.length ? Math.min(...steps) : undefined;
}

/** The furthest step someone may go to: the first that isn't complete yet, or the last. */
export function reachableStep(complete: Record<OrderStep, boolean>) {
	const first = orderSteps.findIndex((step) => !complete[step]);
	return first === -1 ? orderSteps.length : first + 1;
}

/**
 * How to go to step `to` in the tab's history, whose entries on this page are the steps of `trail`,
 * the last one shown. Going on adds an entry; going to one that was shown goes `back` to it, so that
 * back (or a swipe) from there leaves the form as it would have. One that was skipped takes the
 * place of the step it's before.
 */
export function moveInTrail(
	trail: readonly number[],
	to: number,
): { back: number } | { replace: boolean; trail: number[] } {
	const shown = trail.lastIndexOf(to);
	if (shown !== -1) return { back: trail.length - 1 - shown };
	const before = trail.filter((step) => step < to);
	return { replace: before.length < trail.length, trail: [...before, to] };
}
