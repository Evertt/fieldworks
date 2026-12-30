<!--
	A done order's work order (werkbon) in the customer portal, to print: the same as the office's,
	with only the customer's units at the contact's sites. The app bar leads back to the order and
	prints it; on paper only the work order.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import PrintButton from "#lib/components/print-button.svelte";
	import PrintSheet from "#lib/components/print-sheet.svelte";
	import AppBar from "#lib/shells/app-bar.svelte";
	import { getClientWorkOrder } from "#modules/checklists/customer/client-checklists.remote.ts";
	import WorkOrder from "#modules/checklists/detail/work-order.svelte";

	let {
		params,
	}: {
		params: RouteParams<"/(mobile)/(customer)/(modules)/checklists/portal/work-orders/[number]">;
	} = $props();

	const data = $derived(await getClientWorkOrder(params.number));
</script>

<AppBar
	title={m.checklists_work_order_title({ number: data.order.number })}
	back={{
		href: resolve("/(mobile)/(customer)/portal/orders/[number]", { number: data.order.number }),
		label: data.order.number,
	}}
>
	{#snippet actions()}
		<PrintButton label={m.checklists_print()} variant="ghost" icon />
	{/snippet}
</AppBar>

<PrintSheet class="rounded-xl p-4">
	<WorkOrder {data} heading="h2" />
</PrintSheet>
