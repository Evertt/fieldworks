/**
 * The steps an order goes through as the office follows them on its page. Pure: `<OrderProgress>`
 * draws them.
 */
import type { StepState } from "#lib/components/steps.ts";
import type { OrderStatus } from "#lib/models.ts";

/** The statuses that are a step of their own; the others are part of one. */
const allSteps = ["quote", "scheduled", "in_progress", "completed", "invoiced"] as const;

export interface ProgressStep {
	key: (typeof allSteps)[number];
	/** The status that names it: where the order is, its own. */
	status: OrderStatus;
	state: StepState;
}

/** The step an order with `status` is at; none once it's cancelled. */
function stepOf(status: OrderStatus): ProgressStep["key"] | undefined {
	switch (status) {
		case "awaiting_acceptance":
			return "quote";
		case "on_the_way":
			return "in_progress";
		case "cancelled":
			return undefined;
		default:
			return status;
	}
}

/**
 * The steps of an order with `status`, in their order; none for a cancelled one. It ends with
 * `invoiced` only where something invoices (`invoices`), or once it was.
 */
export function progressSteps(status: OrderStatus, invoices: boolean): ProgressStep[] {
	const at = stepOf(status);
	if (!at) return [];
	const steps = allSteps.filter((key) => key !== "invoiced" || invoices || at === "invoiced");
	const current = steps.indexOf(at);
	return steps.map((key, i) => ({
		key,
		status: i === current ? status : key,
		// The last step has nothing after it to do.
		state:
			i < current || (i === current && i === steps.length - 1)
				? "done"
				: i === current
					? "current"
					: "upcoming",
	}));
}
