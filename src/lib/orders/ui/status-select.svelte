<!--
	@component
	An order's status as its badge, which is also a select of the statuses it can be given by hand
	(`statusChoices()`; just the badge when there are none). In the orders list and on its page.
-->
<script lang="ts">
	import type { ComponentProps } from "svelte";

	import BadgeSelect, { type BadgeOption } from "#lib/components/badge-select.svelte";
	import type { OrderStatus } from "#lib/models.ts";

	import { orderStatusDisplay } from "../display.ts";
	import { statusChoices } from "../lifecycle.ts";

	let {
		number,
		status,
		fixed = false,
		...select
	}: {
		number: string;
		status: OrderStatus;
		/** Shows the status as a plain badge. */
		fixed?: boolean;
	} & Pick<ComponentProps<typeof BadgeSelect<OrderStatus>>, "onchange" | "filter"> = $props();

	const option = (value: OrderStatus): BadgeOption<OrderStatus> => ({
		value,
		label: orderStatusDisplay[value].label,
		icon: orderStatusDisplay[value].icon,
		variant: orderStatusDisplay[value].tone,
	});
</script>

<BadgeSelect
	current={option(status)}
	options={fixed ? [] : statusChoices(status).map(option)}
	label={m.orders_status_of({ number })}
	{...select}
/>
