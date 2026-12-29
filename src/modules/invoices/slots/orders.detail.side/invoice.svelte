<!--
	@component
	The invoices module's card on an order's page (`orders.detail.side`, `#lib/orders/extensions.ts`):
	the invoice the order is on, or, once it's completed, a way to bill it. Nothing before that.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { formatDate, messageParts } from "#lib/i18n/index.ts";

	import { invoiceStateDisplay } from "../../display.ts";
	import { getOrderInvoice } from "../../invoices.remote.ts";
	import InvoiceLink from "../../ui/invoice-link.svelte";
	import { newInvoiceHref } from "../../ui/new-invoice.ts";

	let { number, id }: { number: string; id: number } = $props();

	const data = $derived(await getOrderInvoice(number));
	// Whether it can be billed follows its status.
	refreshOnRecordChange(
		() => ({ type: "order", id }),
		() => getOrderInvoice(number).refresh(),
	);
</script>

{#if data.invoice || data.voided.length || data.status === "completed"}
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.invoices_column_invoice()}</Card.Title>
			<Card.Description>
				{#if data.invoice}
					{const { number, issuedOn } = $derived(data.invoice)}
					{const parts = $derived(
						messageParts((slot) =>
							issuedOn
								? m.invoices_invoiced_on({ invoice: slot("invoice"), date: formatDate(issuedOn) })
								: m.invoices_on_draft({ invoice: slot("invoice") }),
						),
					)}
					{#each parts as part, i (i)}{#if "text" in part}{part.text}{:else}<InvoiceLink
								{number}
							/>{/if}{/each}
				{:else}
					{m.invoices_not_invoiced()}
				{/if}
			</Card.Description>
			{#if data.invoice}
				<Card.Action>
					<EnumBadge display={invoiceStateDisplay} value={data.invoice.state} />
				</Card.Action>
			{/if}
		</Card.Header>
		{#if !data.invoice || data.voided.length}
			<Card.Content class="flex flex-col items-start gap-3 text-sm">
				{#if data.voided.length}
					<p class="text-muted-foreground">
						{m.invoices_voided_list({ numbers: data.voided.join(", ") })}
					</p>
				{/if}
				{#if !data.invoice && data.status === "completed"}
					<Button variant="outline" size="sm" href={newInvoiceHref(data.customerCode)}>
						<PlusIcon data-icon="inline-start" />
						{m.invoices_new_for_customer()}
					</Button>
				{/if}
			</Card.Content>
		{/if}
	</Card.Root>
{/if}
