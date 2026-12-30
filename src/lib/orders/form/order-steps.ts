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

/** What the steps' own rules look at. */
export interface StepAnswers {
	customer: boolean;
	/** Whether the customer has sites to choose from. */
	hasSites: boolean;
	site: boolean;
	type: boolean;
	description: string | null | undefined;
}
export type MissingAnswer = "customer" | "site" | "type" | "work";

/**
 * What each step still needs before the next one, if anything: the one rule for how far someone may
 * go and for what the step says it needs.
 */
export function missingAnswers(answers: StepAnswers): Record<OrderStep, MissingAnswer | undefined> {
	const place = answers.hasSites && !answers.site ? "site" : undefined;
	return {
		contact: answers.customer ? place : "customer",
		order: answers.type ? undefined : "type",
		work: answers.description?.trim() ? undefined : "work",
		extra: undefined,
	};
}

/** The furthest step someone may go to: the first that still needs an answer, or the last. */
export function reachableStep(missing: ReturnType<typeof missingAnswers>) {
	const first = orderSteps.findIndex((step) => missing[step]);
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

interface Field<T = string> {
	set(value: T): void;
}
interface TimeField extends Field {
	value(): string | null | undefined;
}

/** Write only the fields affected by a change. Other fields may still be untouched. */
export function orderChanges(
	read: () => {
		customerId: Field;
		siteId: Field;
		equipmentIds: Field<string[]>;
		contactName: Field;
		contactPhone: Field;
		contactEmail: Field;
		scheduledFor: TimeField;
		scheduledUntil: TimeField;
		scheduledTime: TimeField;
		untilTime: TimeField;
	},
) {
	function chooseSite(id: string) {
		const fields = read();
		fields.siteId.set(id);
		// Another site has its own units and contact.
		fields.equipmentIds.set([]);
		fields.contactName.set("");
		fields.contactPhone.set("");
		fields.contactEmail.set("");
	}

	function chooseCustomer(id: string) {
		const fields = read();
		fields.customerId.set(id);
		chooseSite("");
	}

	function planOn(next: string) {
		const fields = read();
		fields.scheduledFor.set(next);
		if (!next) {
			fields.scheduledTime.set("");
			fields.untilTime.set("");
		} else if (!fields.scheduledTime.value()) {
			fields.scheduledTime.set("08:00");
		}
		// A last day before the first follows it again.
		const last = fields.scheduledUntil.value();
		if (last && (!next || last < next)) fields.scheduledUntil.set("");
	}

	function lastOn(next: string) {
		const fields = read();
		fields.scheduledUntil.set(next);
		if (next && next !== fields.scheduledFor.value() && !fields.untilTime.value())
			fields.untilTime.set("17:00");
	}

	return { chooseCustomer, chooseSite, planOn, lastOn };
}
