/**
 * The planner's unfinished orders, as the new order's form uses them: it keeps its own when it's left,
 * offers the earlier ones on a fresh start, and is done with its own once the order is made. Call it
 * while the form's component initializes, after its last `await`.
 */
import { onMount, tick } from "svelte";

import type { ContinueForm, FormDraft } from "#lib/components/form/form-snapshot.ts";
import { ran } from "#lib/components/form/submitted.ts";

import { getOrderFormOptions } from "../order.remote.ts";
import { available, type currentOrderDrafts, type OrderDraft } from "./order-drafts.ts";

export function continueDrafts(
	/** The planner shell's; none where orders can't be resumed (the office's pages). */
	drafts: ReturnType<typeof currentOrderDrafts> | undefined,
	order: {
		options: () => Awaited<ReturnType<typeof getOrderFormOptions>>;
		/** The key its creation is sent under, which also names its draft. */
		key: () => { value(): string | null | undefined; set(key: string): void };
		/** Whether it starts from another record, so that no earlier draft is offered. */
		prefilled: () => boolean;
		/** How far it is, with the answers the starting URL gave; none while there's nothing to keep. */
		progress: () => Pick<OrderDraft, "step" | "customerId" | "siteId" | "unitIds"> | undefined;
		/** Shows the step a resumed draft was left at. */
		showStep: (step: number) => void;
	},
) {
	let offered = $state.raw<OrderDraft[]>([]);
	const choices = $derived(offered.filter((draft) => drafts?.open(draft.key)));
	let checking = $state(false);
	let restore: (form: FormDraft) => void;

	const continuation: ContinueForm | undefined = drafts && {
		connect: (resume) => (restore = resume),
		allow(draft) {
			const key = draft.input?.clientKey;
			if (typeof key !== "string" || !drafts.open(key)) return false;
			offered = [];
			return true;
		},
		keep(draft) {
			const key = draft.input?.clientKey;
			const progress = typeof key === "string" && order.progress();
			if (typeof key !== "string" || !progress) return;
			const { customerId, siteId, unitIds } = progress;
			// Materialize defaults inherited from the starting URL. Nothing from this
			// order needs to be put into a URL when it is opened again.
			const input = { ...draft.input, customerId, siteId, equipmentIds: unitIds.map(String) };
			drafts.keep({
				key,
				owner: order.options().draftOwner,
				...progress,
				form: { ...draft, input },
			});
		},
	};

	// Part of the existing form snapshot. An interrupted create retries this operation
	// even after navigating away. Older servers continue to use their normal redirect.
	onMount(() => {
		if (!drafts || order.key().value()) return;
		order.key().set(crypto.randomUUID());
		if (!order.prefilled()) offered = drafts.list(order.options().draftOwner);
	});

	// A receipt arriving after the planner moved on may close its own draft,
	// but must not navigate away from what the planner is doing now.
	let active = true;
	onMount(() => () => {
		active = false;
	});

	return {
		/** For the `RecordForm`. */
		continuation,
		/** The unfinished orders to choose from. */
		get choices() {
			return choices;
		},
		/** Whether one is being checked against the current customers, sites and units. */
		get checking() {
			return checking;
		},
		async resume(draft: OrderDraft) {
			checking = true;
			const refreshed = await ran(() => getOrderFormOptions().refresh());
			await tick();
			// The planner may have opened a different page while the options were loading.
			if (!active) return;
			checking = false;
			if (!refreshed || !drafts?.open(draft.key) || !available(draft, order.options())) return;
			restore(draft.form);
			await tick();
			if (active && !choices.length) order.showStep(draft.step);
		},
		discard: (draft: OrderDraft) => drafts?.close(draft.key),
		/** The order is made: closes its draft. Answers whether the planner is still at its form. */
		finish() {
			const key = order.key().value();
			if (key) drafts?.close(key);
			return active;
		},
	};
}
