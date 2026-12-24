<!--
	@component
	An order's status on its page: the badge, to give it another by hand as in the orders list.
-->
<script lang="ts">
	import type { OrderStatus } from "#lib/models.ts";

	import { changeOrderStatus } from "../list/change-status.ts";
	import { getOrderFacets, getOrders } from "../list/order-list.remote.ts";
	import { getOrder } from "../order.remote.ts";
	import StatusSelect from "../ui/status-select.svelte";

	let { order }: { order: { id: number; number: string; status: OrderStatus } } = $props();
</script>

<StatusSelect
	number={order.number}
	status={order.status}
	onchange={(to) =>
		changeOrderStatus(order, to, {
			updates: [getOrder(order.number)],
			undone: () => [getOrder(order.number), getOrders, getOrderFacets],
		})}
/>
