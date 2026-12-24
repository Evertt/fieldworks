<!-- An order for the planner on the road: accept or plan it, see the work, and call the customer. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import NavigationIcon from "@lucide/svelte/icons/navigation";
	import PhoneIcon from "@lucide/svelte/icons/phone";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import DetailItem from "#lib/components/detail-item.svelte";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { SiteCard } from "#lib/customers/components.ts";
	import { directionsTo } from "#lib/customers/index.ts";
	import { formatDateTime } from "#lib/i18n/index.ts";
	import {
		AcceptanceCard,
		JobDetails,
		NotesList,
		OrderDocuments,
		OrderPhotosCard,
		OrderTags,
		TimeCard,
		TypeLabel,
		WorkUnits,
		OrderThread,
	} from "#lib/orders/components.ts";
	import {
		mayAddPhotos,
		mayEditOrder,
		orderPriorityDisplay,
		orderStatusDisplay,
		plannedUntil,
	} from "#lib/orders/index.ts";
	import { getAssignableEngineers, getOrder } from "#lib/orders/remotes.ts";

	import PlanDialog from "../plan-dialog.svelte";
	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const [data, engineers] = $derived(
		await Promise.all([getOrder(params.number), getAssignableEngineers()]),
	);
	const order = $derived(data.order);
	const phone = $derived(order.contactPhone ?? data.sites[0]?.contactPhone ?? order.customer.phone);

	refreshOnRecordChange(
		() => ({ type: "order", id: order.id }),
		() => getOrder(params.number).refresh(),
	);
</script>

<svelte:head>
	<title>{order.number}</title>
</svelte:head>

<div class="flex flex-col gap-3">
	<Button href={resolve("/(planner)/planner")} variant="ghost" size="sm" class="-ml-2 self-start">
		<ArrowLeftIcon data-icon="inline-start" />
		{m.portal_planner_to_do()}
	</Button>
	<div class="flex flex-col gap-1">
		<span class="text-sm text-muted-foreground tabular-nums">{order.number}</span>
		<h1 class="text-2xl font-semibold tracking-tight">
			<a
				class="underline-offset-4 hover:underline"
				href={resolve("/(planner)/planner/customers/[code]", { code: order.customer.code })}
				>{order.customer.name}</a
			>
		</h1>
	</div>
	<div class="flex flex-wrap items-center gap-2">
		<EnumBadge display={orderStatusDisplay} value={order.status} />
		<OrderTags tags={data.tags} />
		<EnumBadge display={orderPriorityDisplay} value={order.priority} />
		<TypeLabel type={order.type} />
	</div>
</div>

{#if data.request}<AcceptanceCard {order} request={data.request} />{/if}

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

<Card.Root>
	<Card.Header><Card.Title>{m.portal_job()}</Card.Title></Card.Header>
	<Card.Content class="flex flex-col gap-4">
		<p class="whitespace-pre-line">{order.description}</p>
		{#if order.units.length}<WorkUnits units={order.units} />{/if}
	</Card.Content>
</Card.Root>

<JobDetails {order} site={data.sites[0]} contact />
<Button href={`tel:${phone}`} variant="outline" size="lg" class="h-12">
	<PhoneIcon data-icon="inline-start" />
	{m.portal_call_colleague({ name: order.customer.name })}
</Button>

{#each data.sites as site (site.id)}
	{@const directions = directionsTo(site)}
	<SiteCard {site} title={m.portal_site()}>
		{#snippet actions()}
			{#if directions}
				<Button
					href={directions}
					target="_blank"
					rel="noopener"
					variant="outline"
					size="lg"
					class="h-12"
				>
					<NavigationIcon data-icon="inline-start" />
					{m.portal_navigate()}
				</Button>
			{/if}
		{/snippet}
	</SiteCard>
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
