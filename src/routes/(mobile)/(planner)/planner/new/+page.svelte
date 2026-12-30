<!--
	A new order on the planner's phone, in steps. A customer's page leads here with them filled in
	(`?customer=<code>`), and a unit's could with the unit (`?unit=<serial number>`).
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import { barHeading, titlePhoneBar } from "#lib/components/phone-bar.svelte.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { OrderSteps } from "#lib/orders/components.ts";
	import { form as formParts } from "#lib/orders/extensions.ts";
	import { orderPrefill } from "#lib/orders/index.ts";
	import { createOrder, getOrderFormOptions } from "#lib/orders/remotes.ts";

	// A previous create can still be in flight when a new page opens.
	const instance = $props.id();
	const options = $derived(await getOrderFormOptions());
	const code = $derived(page.url.searchParams.get("customer"));
	const cancelHref = $derived(
		code
			? resolve("/(mobile)/(planner)/planner/customers/[code]", { code })
			: resolve("/(mobile)/(planner)/planner"),
	);

	titlePhoneBar(() => ({
		back: { href: cancelHref, label: m.common_back() },
		title: m.orders_new(),
		repeats: true,
	}));
</script>

<svelte:head>
	<title>{m.orders_new()}</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight" data-page-title {@attach barHeading()}>
	{m.orders_new()}
</h1>

{#key options.draftOwner}
	<OrderSteps
		form={createOrder.for(instance)}
		{options}
		prefill={orderPrefill(page.url.searchParams, options)}
		{cancelHref}
		on="planner"
	>
		{#snippet parts(fields)}
			<ExtensionSlot point={formParts} props={{ order: undefined }} {fields} />
		{/snippet}
	</OrderSteps>
{/key}
