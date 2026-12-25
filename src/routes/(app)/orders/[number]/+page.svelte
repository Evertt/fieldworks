<script lang="ts">
	import { resolve } from "$app/paths";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import RecordPage from "#lib/components/record-page.svelte";
	import { CustomerCard, SiteCard } from "#lib/customers/components.ts";
	import { isDoneOrder } from "#lib/models.ts";
	import {
		AcceptanceCard,
		EngineerCard,
		EquipmentHistoryCard,
		OrderDocuments,
		JobDetails,
		OrderLinesCard,
		SupplierCostsCard,
		OrderPhotosCard,
		OrderThread,
		OrderTags,
		ScheduleCard,
		TimeCard,
		TypeLabel,
		UnitsCard,
		WorkCheckCard,
		WorkReport,
	} from "#lib/orders/components.ts";
	import { points } from "#lib/orders/extensions.ts";
	import {
		jobSpan,
		mayAddPhotos,
		mayDeleteOrder,
		mayEditOrder,
		orderPriorityDisplay,
		orderStatusDisplay,
		spanLength,
	} from "#lib/orders/index.ts";
	import {
		deleteOrder,
		getAssignableEngineers,
		getOrder,
		getOrderFacets,
		getOrderHistory,
		getOrders,
	} from "#lib/orders/remotes.ts";

	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const data = $derived(await getOrder(params.number));
	const order = $derived(data.order);
	const span = $derived(order.scheduledFor && jobSpan(order.scheduledFor, order.scheduledUntil));
</script>

<!-- An invoiced order stays as it was invoiced; one awaiting acceptance is accepted first. -->
<RecordPage
	title={order.number}
	subtitle={order.description}
	list={{ label: m.orders_title(), href: resolve("/(app)/orders") }}
	edit={mayEditOrder(order.status)
		? resolve("/(app)/orders/[number]/edit", { number: order.number })
		: undefined}
	remove={mayDeleteOrder(order.status)
		? {
				form: deleteOrder,
				id: String(order.id),
				undoable: {
					done: m.common_bulk_deleted({ count: order.number }),
					updates: () => [getOrders, getOrderFacets],
				},
			}
		: undefined}
	subject={{ type: "order", id: order.id }}
	slots={points.detail}
	slotProps={{ number: order.number, id: order.id }}
>
	{#snippet badges()}
		<EnumBadge display={orderStatusDisplay} value={order.status} />
		<OrderTags tags={data.tags} />
		<EnumBadge display={orderPriorityDisplay} value={order.priority} />
		<TypeLabel type={order.type} />
	{/snippet}

	{#snippet main()}
		{#if data.request}
			<AcceptanceCard {order} request={data.request} />
		{/if}
		{#if isDoneOrder(order.status)}
			<WorkCheckCard number={order.number} />
		{/if}
		<JobDetails {order} site={data.sites[0]} contact />
		<OrderLinesCard {order} totals={data.totals} />
		<UnitsCard {order} />
		<OrderThread number={order.number} />
		<OrderDocuments number={order.number} office />
		<SupplierCostsCard number={order.number} />
		<OrderPhotosCard
			orderId={order.id}
			photos={data.photos}
			canAdd={mayAddPhotos("office", order.status)}
			description={m.orders_photos_description()}
		/>
		{#if order.units.length}
			<EquipmentHistoryCard units={order.units} history={await getOrderHistory(order.number)} />
		{/if}
	{/snippet}

	{#snippet side()}
		<ScheduleCard {order} />
		<TimeCard
			{order}
			entries={data.time}
			canAdd={mayEditOrder(order.status)}
			engineers={await getAssignableEngineers()}
		/>
		<WorkReport
			id={order.id}
			email={order.customer.email}
			version={order.version}
			notes={data.notes}
			signoff={data.signoff ?? data.unsigned}
			done={isDoneOrder(order.status)}
		/>
		<CustomerCard customer={order.customer} title={m.orders_customer()} />
		{#each data.sites as site (site.id)}
			<SiteCard {site} title={m.orders_site()} />
		{/each}
		<EngineerCard
			version={order.version}
			orderId={order.id}
			engineer={order.engineer}
			colleagues={data.colleagues}
			job={span && spanLength(span) > 1 ? span : undefined}
			crew={data.crew}
			choices={mayEditOrder(order.status) ? await getAssignableEngineers() : undefined}
		/>
	{/snippet}
</RecordPage>
