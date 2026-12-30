<!-- The create response and the first detail read are separate outcomes. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import { untrack } from "svelte";

	import { ran } from "#lib/components/form/submitted.ts";
	import ErrorBoundary from "#lib/errors/error-boundary.svelte";
	import { currentOrderDrafts } from "#lib/orders/index.ts";
	import { getOrder, getAssignableEngineers } from "#lib/orders/remotes.ts";
	import AppBar from "#lib/shells/app-bar.svelte";

	import type { PageProps } from "./$types";
	import OrderDetail from "./order-detail.svelte";

	let { params }: PageProps = $props();
	const drafts = currentOrderDrafts();
	const created = untrack(() => drafts.created);
	if (created) drafts.created = undefined;

	let reopening = $state(false);
	async function reopen(retry: () => void) {
		reopening = true;
		// Resetting a component alone can read the same rejected query again.
		const fresh = await ran(() =>
			Promise.all([getOrder(params.number).refresh(), getAssignableEngineers().refresh()]),
		);
		reopening = false;
		if (fresh) retry();
	}
</script>

<svelte:head>
	<title>{params.number}</title>
</svelte:head>

{#snippet receiptBar()}
	<AppBar
		title={params.number}
		back={{ href: resolve("/(mobile)/(planner)/planner"), label: m.portal_planner_to_do() }}
	/>
{/snippet}

{#if created === params.number}
	<ErrorBoundary name="created-order" automatic={false}>
		<OrderDetail {params} />
		{#snippet pending()}
			{@render receiptBar()}
			<p role="status">{m.orders_created_number({ number: created })}</p>
		{/snippet}
		{#snippet failed({ retry })}
			{@render receiptBar()}
			<Empty.Root>
				<Empty.Header>
					<Empty.Media variant="icon"><CircleCheckIcon /></Empty.Media>
					<Empty.Title>{m.orders_created_number({ number: created })}</Empty.Title>
					<Empty.Description>{m.orders_created_load_failed()}</Empty.Description>
				</Empty.Header>
				<Empty.Content>
					<Button onclick={() => reopen(retry)} disabled={reopening} size="lg"
						>{m.orders_open_again()}</Button
					>
					<Button href={resolve("/(mobile)/(planner)/planner")} variant="outline" size="lg"
						>{m.portal_planner_to_do()}</Button
					>
				</Empty.Content>
			</Empty.Root>
		{/snippet}
	</ErrorBoundary>
{:else}
	<OrderDetail {params} />
{/if}
