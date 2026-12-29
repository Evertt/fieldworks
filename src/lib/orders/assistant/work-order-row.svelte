<!--
	@component
	A recent work order on the planning assistant's page, with its check (`getWorkCheck`): the
	verdict, the summary or first flagged point, and whether follow-up is proposed. Links to the
	order, where the check's card shows the rest and creates the follow-up order.
-->
<script lang="ts">
	import ClipboardPlusIcon from "@lucide/svelte/icons/clipboard-plus";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { formatDateTime } from "#lib/i18n/index.ts";

	import { verdictDisplay } from "../detail/verdicts.ts";
	import { getWorkCheck } from "../detail/work-check.remote.ts";
	import OrderLink from "../ui/order-link.svelte";

	let {
		workOrder,
	}: {
		workOrder: {
			number: string;
			description: string;
			customer: string;
			completedAt: Temporal.Instant | null;
		};
	} = $props();

	const check = $derived(await getWorkCheck(workOrder.number));
</script>

<li class="flex items-start gap-4 p-5" data-work-order={workOrder.number}>
	<div class="flex min-w-0 flex-1 flex-col gap-1">
		<p class="flex flex-wrap items-center gap-2 text-sm font-medium">
			<OrderLink number={workOrder.number} />
			<span>{workOrder.description}</span>
		</p>
		<p class="text-xs text-muted-foreground">
			{workOrder.customer}{workOrder.completedAt
				? ` · ${formatDateTime(workOrder.completedAt)}`
				: ""}
		</p>
		{#if check?.summary ?? check?.points[0]?.reason}
			<p class="text-sm">{check?.summary ?? check?.points[0]?.reason}</p>
		{/if}
		{#each check?.requested ?? [] as request (request.number)}
			<p class="text-xs">{m.orders_follow_requested()} · <OrderLink number={request.number} /></p>
		{/each}
		{#if check?.followUp}
			<p class="inline-flex items-center gap-1.5 text-xs text-info">
				<ClipboardPlusIcon class="size-3.5" aria-hidden="true" />
				{m.orders_check_follow_up()}: {check.followUp.description}
			</p>
		{/if}
	</div>
	{#if check}
		<EnumBadge display={verdictDisplay} value={check.verdict} />
	{/if}
</li>
