<!--
	@component
	The planner's unfinished orders, over a new one: each can be resumed where it was left, or
	discarded. One whose customer, site or units are gone by now can only be discarded.
-->
<script lang="ts">
	import type { getOrderFormOptions } from "../order.remote.ts";
	import { available, type OrderDraft } from "./order-drafts.ts";

	let {
		drafts,
		options,
		stepName,
		disabled,
		onresume,
		ondiscard,
	}: {
		drafts: OrderDraft[];
		options: Awaited<ReturnType<typeof getOrderFormOptions>>;
		/** The name of a step by its number, from 1. */
		stepName: (step: number) => string;
		/** While one is being resumed. */
		disabled: boolean;
		onresume: (draft: OrderDraft) => void;
		ondiscard: (draft: OrderDraft) => void;
	} = $props();
</script>

<details data-order-drafts>
	<summary class="cursor-pointer py-3 font-medium text-primary"
		>{m.orders_drafts_title()} · {drafts.length}</summary
	>
	<div class="flex flex-col gap-4 pb-4">
		<p class="text-sm text-muted-foreground">{m.orders_drafts_session()}</p>
		{#each drafts as draft (draft.key)}
			<div class="flex flex-col gap-3 rounded-xl border bg-card p-4">
				{#if available(draft, options)}
					<h3 class="font-semibold wrap-anywhere">
						{options.customers.find((customer) => String(customer.id) === draft.customerId)?.name}
					</h3>
					{#if typeof draft.form.input?.description === "string"}
						<p class="line-clamp-2 wrap-anywhere">{draft.form.input.description}</p>
					{/if}
					<p class="text-sm text-muted-foreground">{stepName(draft.step)}</p>
					<Button type="button" {disabled} class="min-h-12" onclick={() => onresume(draft)}>
						{m.orders_draft_resume()}
					</Button>
				{:else}
					<p role="alert">{m.orders_draft_invalid()}</p>
				{/if}
				<Button type="button" {disabled} variant="ghost" onclick={() => ondiscard(draft)}
					>{m.orders_draft_discard()}</Button
				>
			</div>
		{/each}
	</div>
</details>
