<!--
	What was done before for the customer of one of the engineer's orders, the last first: a colleague's
	work too.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import HistoryIcon from "@lucide/svelte/icons/history";

	import OlderLinks, { beforeIn } from "#lib/components/older-links.svelte";
	import { formatDate } from "#lib/i18n/index.ts";
	import { TypeLabel } from "#lib/orders/components.ts";
	import { unitsSummary } from "#lib/orders/index.ts";

	import PhoneHeading from "../../../../../phone-heading.svelte";
	import { getEarlierOrders } from "../../earlier.remote.ts";
	import { getMyOrder } from "../../portal.remote.ts";
	import { followOrder } from "../follow-order.ts";
	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const [mine, earlier] = $derived(
		await Promise.all([
			getMyOrder(params.number),
			getEarlierOrders({ number: params.number, before: beforeIn(page.url) }),
		]),
	);

	// Of another customer once the office changes that, or no longer theirs to read.
	followOrder(
		() => mine.order,
		() => {
			void getMyOrder(params.number).refresh();
			void getEarlierOrders({ number: params.number, before: beforeIn(page.url) }).refresh();
		},
	);
</script>

<svelte:head>
	<title>{m.portal_earlier()} · {m.portal_title()}</title>
</svelte:head>

<PhoneHeading
	back={{
		href: resolve("/(mobile)/(engineer)/my/[number]", { number: params.number }),
		label: params.number,
	}}
	above={mine.order.customer.name}
	title={m.portal_earlier()}
>
	<p class="text-muted-foreground">
		{m.portal_earlier_description({ customer: mine.order.customer.name })}
	</p>
</PhoneHeading>

{#if earlier.orders.length}
	<Card.Root>
		<Card.Content>
			<ul class="flex flex-col divide-y">
				{#each earlier.orders as order (order.id)}
					<li>
						<a
							href={resolve("/(mobile)/(engineer)/my/[number]/earlier/[earlier]", {
								number: params.number,
								earlier: order.number,
							})}
							data-earlier={order.number}
							class="-mx-2 flex flex-col gap-1 rounded-md px-2 py-3 text-sm transition-colors hover:bg-accent"
						>
							<span class="flex items-center justify-between gap-2">
								<span class="text-base font-semibold tabular-nums">{formatDate(order.doneAt)}</span>
								<span class="text-xs text-muted-foreground tabular-nums">{order.number}</span>
							</span>
							<span class="line-clamp-2">{order.description}</span>
							{#if order.unit}
								<span class="text-muted-foreground"
									>{unitsSummary(order.unit, order.unitCount)}</span
								>
							{/if}
							<span class="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
								<TypeLabel type={order.type} />
								{order.engineer}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
{:else}
	<Empty.Root class="border">
		<Empty.Header>
			<Empty.Media variant="icon"><HistoryIcon /></Empty.Media>
			<Empty.Title>{m.portal_earlier_none()}</Empty.Title>
			<Empty.Description>{m.portal_earlier_none_description()}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/if}

<OlderLinks older={earlier.older} />
