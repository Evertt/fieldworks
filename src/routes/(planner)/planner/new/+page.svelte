<!--
	A new order on the planner's phone, in steps. A customer's page leads here with them filled in
	(`?customer=<code>`), and a unit's could with the unit (`?unit=<serial number>`).
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { OrderSteps } from "#lib/orders/components.ts";
	import { form as formParts } from "#lib/orders/extensions.ts";
	import { orderPrefill } from "#lib/orders/index.ts";
	import { createOrder, getOrderFormOptions } from "#lib/orders/remotes.ts";

	const options = $derived(await getOrderFormOptions());
	const code = $derived(page.url.searchParams.get("customer"));
</script>

<svelte:head>
	<title>{m.orders_new()}</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">{m.orders_new()}</h1>

<OrderSteps
	form={createOrder}
	{options}
	prefill={orderPrefill(page.url.searchParams, options)}
	cancelHref={code
		? resolve("/(planner)/planner/customers/[code]", { code })
		: resolve("/(planner)/planner")}
	on="planner"
>
	{#snippet parts(fields)}
		<ExtensionSlot point={formParts} props={{ order: undefined }} {fields} />
	{/snippet}
</OrderSteps>
