<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import RecordPage from "#lib/components/record-page.svelte";
	import { OrderLink } from "#lib/orders/components.ts";
	import Edit from "#modules/quotations/edit.svelte";
	import { getQuotation, sendQuotation } from "#modules/quotations/quotations.remote.ts";
	import Sheet from "#modules/quotations/sheet.svelte";
	let { params }: { params: RouteParams<"/(app)/(modules)/quotations/[number]"> } = $props();
	const data = $derived(await getQuotation(params.number));
	refreshOnActivity(() => getQuotation(params.number).refresh(), {
		types: ["quotation", "customer", "material"],
	});
	const current = $derived(data.items[0]);
</script>

<RecordPage
	title={current.number}
	subtitle={current.title}
	list={{ label: m.quotations_title(), href: resolve("/(app)/(modules)/quotations") }}
	subject={{ type: "quotation", id: current.id }}
	printMain
>
	{#snippet main()}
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
		{/each}
	{/snippet}
</RecordPage>
