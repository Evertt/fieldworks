<!--
	@component
	When an order was made, is scheduled for and was completed, on its page.
-->
<script lang="ts">
	import DetailItem from "#lib/components/detail-item.svelte";
	import { formatDate, formatDateTime } from "#lib/i18n/index.ts";

	import type { getOrder } from "../order.remote.ts";

	let {
		order,
	}: {
		order: Pick<
			Awaited<ReturnType<typeof getOrder>>["order"],
			"createdAt" | "scheduledFor" | "scheduledUntil" | "completedAt"
		>;
	} = $props();
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.orders_schedule()}</Card.Title>
	</Card.Header>
	<Card.Content>
		<dl class="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-4">
			<DetailItem label={m.orders_column_created()} value={formatDate(order.createdAt)} />
			<DetailItem
				label={m.orders_column_scheduled()}
				value={order.scheduledFor && formatDateTime(order.scheduledFor)}
			/>
			<DetailItem
				label={m.orders_column_completed()}
				value={order.completedAt && formatDate(order.completedAt)}
			/>
			{#if order.scheduledUntil}<DetailItem
					label={m.orders_until()}
					value={formatDateTime(order.scheduledUntil)}
				/>{/if}
		</dl>
	</Card.Content>
</Card.Root>
