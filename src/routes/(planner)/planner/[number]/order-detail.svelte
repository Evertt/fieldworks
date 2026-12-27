<!-- An order for the planner on the road: accept or plan it, see the work, and call the customer. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import PhoneIcon from "@lucide/svelte/icons/phone";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import DetailItem from "#lib/components/detail-item.svelte";
	import { SiteCard } from "#lib/customers/components.ts";
	import { formatDateTime } from "#lib/i18n/index.ts";
	import { isAwaitingAcceptance } from "#lib/models.ts";
	import {
		AcceptanceActions,
		AcceptanceCard,
		JobDetails,
		NotesList,
		OrderDocuments,
		OrderPhotosCard,
		TimeCard,
		OrderThread,
	} from "#lib/orders/components.ts";
	import { mayAddPhotos, mayEditOrder, plannedUntil } from "#lib/orders/index.ts";
	import { getAssignableEngineers, getOrder } from "#lib/orders/remotes.ts";

	import JobCard from "../../../job-card.svelte";
	import PhoneHeading from "../../../phone-heading.svelte";
	import PlanDialog from "../plan-dialog.svelte";
	import type { PageProps } from "./$types";

	let { params }: Pick<PageProps, "params"> = $props();

	const [data, engineers] = $derived(
		await Promise.all([getOrder(params.number), getAssignableEngineers()]),
	);
	const order = $derived(data.order);
	let acceptance = $state<ReturnType<typeof AcceptanceActions>>();
	const phone = $derived(order.contactPhone ?? data.sites[0]?.contactPhone ?? order.customer.phone);

	refreshOnRecordChange(
		() => ({ type: "order", id: order.id }),
		() => getOrder(params.number).refresh(),
	);
</script>

<svelte:head>
	<title>{order.number}</title>
</svelte:head>

<PhoneHeading
	back={{ href: resolve("/(planner)/planner"), label: m.portal_planner_to_do() }}
	above={order.number}
	title={order.customer.name}
	href={resolve("/(planner)/planner/customers/[code]", { code: order.customer.code })}
	{order}
	tags={data.tags}
/>
<Button
	href={resolve("/(app)/orders/[number]", { number: order.number })}
	variant="outline"
	size="lg"
	class="h-12"
>
	{m.portal_planner_full_order()}
</Button>

{#if data.request}
	<AcceptanceCard {order} request={data.request} onaccept={(visit) => acceptance?.propose(visit)} />
{/if}
{#if isAwaitingAcceptance(order.status)}
	<div class="flex justify-end gap-2">
		<AcceptanceActions {order} {engineers} bind:this={acceptance} />
	</div>
{/if}

<Card.Root>
	<Card.Header><Card.Title>{m.orders_schedule()}</Card.Title></Card.Header>
	<Card.Content class="flex flex-col gap-4">
		<dl class="grid grid-cols-2 gap-4">
			<DetailItem
				label={m.orders_accept_engineer()}
				value={[order.engineer?.name, ...data.colleagues.map((one) => one.name)]
					.filter(Boolean)
					.join(", ") || m.portal_planner_nobody()}
			/>
			<DetailItem
				label={m.orders_column_scheduled()}
				value={order.scheduledFor
					? `${formatDateTime(order.scheduledFor)}${plannedUntil(order.scheduledFor, order.scheduledUntil)}`
					: m.portal_not_planned()}
			/>
		</dl>
		{#if order.status === "quote" || order.status === "scheduled"}<PlanDialog {order} />{/if}
		{#if order.engineer}
			<Button href={`tel:${order.engineer.phone}`} variant="outline" size="lg" class="h-12">
				<PhoneIcon data-icon="inline-start" />
				{m.portal_call_colleague({ name: order.engineer.name })}
			</Button>
		{/if}
	</Card.Content>
</Card.Root>

<JobCard {order} />

<JobDetails {order} site={data.sites[0]} contact />
<Button href={`tel:${phone}`} variant="outline" size="lg" class="h-12">
	<PhoneIcon data-icon="inline-start" />
	{m.portal_call_colleague({ name: order.customer.name })}
</Button>

{#each data.sites as site (site.id)}
	<SiteCard {site} title={m.portal_site()} directions />
{/each}

<TimeCard {order} entries={data.time} canAdd={mayEditOrder(order.status)} {engineers} size="lg" />
{#if data.notes.length}
	<Card.Root>
		<Card.Header><Card.Title>{m.portal_notes()}</Card.Title></Card.Header>
		<Card.Content><NotesList notes={data.notes} /></Card.Content>
	</Card.Root>
{/if}
<OrderThread number={order.number} />
<OrderDocuments number={order.number} office />
<OrderPhotosCard
	orderId={order.id}
	photos={data.photos}
	canAdd={mayAddPhotos("office", order.status)}
	size="lg"
/>
