<!--
	@component
	Invoicing's button for an order's next step, at the top of its page (`orders.next`,
	`#lib/orders/extensions.ts`): bills a completed order, or opens the draft it's on.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import ReceiptIcon from "@lucide/svelte/icons/receipt";

	import type { OrderStatus } from "#lib/models.ts";

	import { getOrderInvoice } from "../../invoices.remote.ts";
	import { newInvoiceHref } from "../../ui/new-invoice.ts";

	let { number, status }: { number: string; status: OrderStatus } = $props();

	// The module's card on the page (`orders.detail.side`) keeps it up to date.
	const data = $derived(await getOrderInvoice(number));
</script>

{#if status === "completed"}
	<Button
		href={data.invoice
			? resolve("/(app)/(modules)/invoices/[number]", { number: data.invoice.number })
			: newInvoiceHref(data.customerCode, number)}
	>
		<ReceiptIcon data-icon="inline-start" />
		{data.invoice ? m.invoices_open_draft() : m.invoices_invoice_order()}
	</Button>
{/if}
