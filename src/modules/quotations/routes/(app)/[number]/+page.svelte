<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import RecordPage from "#lib/components/record-page.svelte";
	import { OrderLink } from "#lib/orders/components.ts";
	import Edit from "#modules/quotations/edit.svelte";
	import { getQuotation } from "#modules/quotations/quotations.remote.ts";
	import Send from "#modules/quotations/send.svelte";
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
					{#if !offer.expired}
						<Send
							{offer}
							address={data.clients.find((c) => c.id === offer.customerId)?.email ?? ""}
						/>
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
