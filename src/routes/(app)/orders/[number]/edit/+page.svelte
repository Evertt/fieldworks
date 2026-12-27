<script lang="ts">
	import { resolve } from "$app/paths";
	import LockIcon from "@lucide/svelte/icons/lock";

	import EditedRecord from "#lib/components/form/edited-record.svelte";
	import HeldDraft from "#lib/components/form/held-draft.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { isEditableOrder } from "#lib/models.ts";
	import { OrderForm } from "#lib/orders/components.ts";
	import { form as formParts } from "#lib/orders/extensions.ts";
	import { recordsLabour } from "#lib/orders/index.ts";
	import { getOrder, getOrderFormOptions, updateOrder } from "#lib/orders/remotes.ts";

	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const { order, time } = $derived(await getOrder(params.number));
	const editable = $derived(isEditableOrder(order.status));
	const orderHref = $derived(resolve("/(app)/orders/[number]", { number: order.number }));

	/** Reads the order afresh, for its version: the modules' parts are read after it. */
	async function latest() {
		const query = getOrder(params.number);
		await query.refresh();
		return query.current?.order.version ?? order.version;
	}
</script>

<PageHeader
	title={m.orders_edit_title({ number: order.number })}
	description={order.customer.name}
	breadcrumbs={[
		{ label: m.orders_title(), href: resolve("/(app)/orders") },
		{ label: order.number, href: orderHref },
		{ label: m.common_edit() },
	]}
/>

<!-- Whether it can be edited is known once it's read afresh; a draft waits while it can't be. -->
{#key order.number}
	<EditedRecord type="order" record={order} locked={!editable} {latest}>
		{#snippet children(version)}
			{#if editable}
				<OrderForm
					form={updateOrder}
					order={{ ...order, version }}
					hoursFromTime={time.some(recordsLabour)}
					options={await getOrderFormOptions()}
					cancelHref={orderHref}
				>
					{#snippet parts(fields)}
						<ExtensionSlot
							point={formParts}
							props={{ order: { id: order.id } }}
							{fields}
							shown={updateOrder.fields.parts}
						/>
					{/snippet}
				</OrderForm>
			{:else}
				<HeldDraft id="order" />
				<Empty.Root class="border">
					<Empty.Header>
						<Empty.Media variant="icon">
							<LockIcon />
						</Empty.Media>
						<Empty.Title>{m.orders_invoiced_title({ number: order.number })}</Empty.Title>
						<Empty.Description>{m.orders_invoiced_description()}</Empty.Description>
					</Empty.Header>
					<Empty.Content>
						<Button href={orderHref}>{m.orders_back_to_order()}</Button>
					</Empty.Content>
				</Empty.Root>
			{/if}
		{/snippet}
	</EditedRecord>
{/key}
