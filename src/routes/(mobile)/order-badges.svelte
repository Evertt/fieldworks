<!-- The order details below the app bar, with tags for the planner. -->
<script lang="ts">
	import type { ComponentProps } from "svelte";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import type { OrderPriority, OrderStatus, OrderType } from "#lib/models.ts";
	import { OrderTags, TypeLabel } from "#lib/orders/components.ts";
	import { orderPriorityDisplay, orderStatusDisplay } from "#lib/orders/index.ts";

	let {
		order,
		tags = [],
	}: {
		order: { status: OrderStatus; priority: OrderPriority; type: OrderType };
		tags?: ComponentProps<typeof OrderTags>["tags"];
	} = $props();
</script>

<div class="flex flex-wrap items-center gap-2" data-order-badges>
	<EnumBadge display={orderStatusDisplay} value={order.status} />
	<OrderTags {tags} />
	<EnumBadge display={orderPriorityDisplay} value={order.priority} />
	<TypeLabel type={order.type} />
</div>
