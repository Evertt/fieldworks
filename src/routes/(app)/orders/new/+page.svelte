<!--
	A new order, from a customer or unit if the address says so (`?customer=<code>`,
	`?unit=<serial number>`): all on one page, or on a phone in steps.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { ComponentProps } from "svelte";

	import PageHeader from "#lib/components/page-header.svelte";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { IsMobile } from "#lib/hooks/is-mobile.svelte.ts";
	import { OrderForm, OrderSteps } from "#lib/orders/components.ts";
	import { form as formParts } from "#lib/orders/extensions.ts";
	import { orderPrefill } from "#lib/orders/index.ts";
	import { createOrder, getOrderFormOptions } from "#lib/orders/remotes.ts";

	const phone = new IsMobile();
	const options = $derived(await getOrderFormOptions());
	const prefill = $derived(orderPrefill(page.url.searchParams, options));
	const cancelHref = resolve("/(app)/orders");
</script>

<PageHeader
	title={m.orders_new()}
	description={phone.current ? undefined : m.orders_new_description()}
	breadcrumbs={[
		{ label: m.orders_title(), href: resolve("/(app)/orders") },
		{ label: m.orders_breadcrumb_new() },
	]}
/>

{#snippet parts(fields: Parameters<NonNullable<ComponentProps<typeof OrderForm>["parts"]>>[0])}
	<ExtensionSlot point={formParts} props={{ order: undefined }} {fields} />
{/snippet}

{#if phone.current}
	<OrderSteps form={createOrder} {options} {prefill} {cancelHref} on="office" {parts} />
{:else}
	<OrderForm form={createOrder} {options} {prefill} {cancelHref} {parts} />
{/if}
