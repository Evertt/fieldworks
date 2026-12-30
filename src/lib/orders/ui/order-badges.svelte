<!--
	@component
	An order's status, priority and type below a phone page's app bar, with its tags for the planner.
-->
<script lang="ts">
	import type { ComponentProps } from "svelte";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import type { OrderPriority, OrderStatus, OrderType } from "#lib/models.ts";

	import { orderPriorityDisplay, orderStatusDisplay } from "../display.ts";
	import OrderTags from "./order-tags.svelte";
	import TypeLabel from "./type-label.svelte";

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
