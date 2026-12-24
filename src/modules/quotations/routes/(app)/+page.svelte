<script lang="ts">
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import { OrderLink } from "#lib/orders/components.ts";
	import Edit from "#modules/quotations/edit.svelte";
	import { getQuotations, sendQuotation } from "#modules/quotations/quotations.remote.ts";
	import Sheet from "#modules/quotations/sheet.svelte";
	const _props: { params: RouteParams<"/(app)/(modules)/quotations"> } = $props();
	const data = $derived(await getQuotations());
	refreshOnActivity(() => getQuotations().refresh(), {
		types: ["quotation", "customer", "material"],
	});
</script>

<div class="print:hidden">
	<PageHeader title={m.quotations_title()} description={m.quotations_intro()}>
		{#snippet actions()}<Edit {data} />{/snippet}
	</PageHeader>
</div>
{#each data.items as offer (offer.id)}
	<Sheet {offer}>
		{#if offer.state === "sent" || offer.state === "draft"}
			{@const label = offer.state === "sent" ? m.quotations_resend() : m.quotations_send()}
			{#if !offer.expired}
				<ConfirmDialog
					form={sendQuotation.for(String(offer.id))}
					hidden={{ id: String(offer.id) }}
					title={label}
					description={m.quotations_send_to({
						address: data.clients.find((c) => c.id === offer.customerId)?.email ?? "",
					})}
					confirmLabel={label}
					done={(ok) => (ok ? m.quotations_mailed() : m.quotations_check_mail())}
				>
					{#snippet trigger(props)}<Button {...props}>{label}</Button>{/snippet}
				</ConfirmDialog>
			{/if}
			<Edit {data} {offer} />
		{:else if offer.state === "rejected"}
			<Edit {data} {offer} />
		{:else if offer.orderNumber}
			<OrderLink number={offer.orderNumber} />
		{/if}
	</Sheet>
{:else}
	<p>{m.quotations_empty()}</p>
{/each}
