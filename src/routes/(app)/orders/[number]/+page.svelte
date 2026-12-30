<script lang="ts">
	import { resolve } from "$app/paths";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import ImageIcon from "@lucide/svelte/icons/image";
	import MessageSquareIcon from "@lucide/svelte/icons/message-square";
	import ReceiptIcon from "@lucide/svelte/icons/receipt";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import RecordPage from "#lib/components/record-page.svelte";
	import { CustomerCard, SiteCard } from "#lib/customers/components.ts";
	import ErrorBoundary from "#lib/errors/error-boundary.svelte";
	import { isAwaitingAcceptance, isDoneOrder } from "#lib/models.ts";
	import {
		AcceptanceActions,
		AcceptanceCard,
		AssistantThinking,
		EngineerCard,
		EquipmentHistoryCard,
		OrderDocuments,
		JobDetails,
		OrderLinesCard,
		SupplierCostsCard,
		OrderPhotosCard,
		OrderProgress,
		OrderStatus,
		OrderThread,
		OrderTags,
		ScheduleCard,
		TimeCard,
		TypeLabel,
		UnitsCard,
		WorkCheckCard,
		WorkPerformed,
		WorkReport,
	} from "#lib/orders/components.ts";
	import { points } from "#lib/orders/extensions.ts";
	import {
		jobSpan,
		mayAddPhotos,
		mayDeleteOrder,
		mayEditOrder,
		orderPriorityDisplay,
		spanLength,
	} from "#lib/orders/index.ts";
	import {
		deleteOrder,
		getAssignableEngineers,
		getOfficeThread,
		getOrder,
		getOrderDocuments,
		getOrderFacets,
		getOrderHistory,
		getOrders,
		getSupplierCosts,
	} from "#lib/orders/remotes.ts";

	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	// The cards' own queries too, to know which are empty: a card asks again for what's here already.
	const [data, history, engineers, thread, documents, costs] = $derived(
		await Promise.all([
			getOrder(params.number),
			getOrderHistory(params.number),
			getAssignableEngineers(),
			getOfficeThread(params.number),
			getOrderDocuments(params.number),
			getSupplierCosts(params.number),
		]),
	);
	const order = $derived(data.order);
	const editable = $derived(mayEditOrder(order.status));

	let acceptance = $state<ReturnType<typeof AcceptanceActions>>();
	const span = $derived(order.scheduledFor && jobSpan(order.scheduledFor, order.scheduledUntil));
</script>

<!-- The cards that may be empty. -->
{#snippet messages()}<OrderThread number={order.number} />{/snippet}
{#snippet orderDocuments()}<OrderDocuments number={order.number} office />{/snippet}
{#snippet supplierCosts()}
	<SupplierCostsCard number={order.number} />
{/snippet}
{#snippet photos()}
	<OrderPhotosCard
		orderId={order.id}
		photos={data.photos}
		internalPhotos={data.internalPhotos}
		units={order.units}
		canAdd={mayAddPhotos("office", order.status)}
		description={m.orders_photos_description()}
	/>
{/snippet}
{#snippet equipmentHistory()}
	<EquipmentHistoryCard units={order.units} {history} />
{/snippet}
{#snippet time()}
	<TimeCard {order} entries={data.time} canAdd={editable} {engineers} />
{/snippet}

<!-- An invoiced order stays as it was invoiced; one awaiting acceptance is accepted first. -->
<RecordPage
	title={order.number}
	subtitle={order.description}
	list={{ label: m.orders_title(), href: resolve("/(app)/orders") }}
	edit={editable ? resolve("/(app)/orders/[number]/edit", { number: order.number }) : undefined}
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
	cards={[
		{
			id: "messages",
			empty: !thread.messages.length,
			add: { label: m.orders_add_message(), icon: MessageSquareIcon },
			follow: { stream: "thread", refresh: () => getOfficeThread(params.number).refresh() },
			card: messages,
		},
		{
			id: "documents",
			empty: !documents.documents.length,
			add: { label: m.orders_add_document(), icon: FileTextIcon },
			follow: { refresh: () => getOrderDocuments(params.number).refresh() },
			card: orderDocuments,
		},
		{
			id: "photos",
			empty: !data.photos.length && !data.internalPhotos.length,
			add: mayAddPhotos("office", order.status)
				? { label: m.orders_add_photos(), icon: ImageIcon }
				: undefined,
			card: photos,
		},
		{
			id: "time",
			empty: !data.time.length,
			add: editable ? { label: m.orders_add_time(), icon: ClockIcon } : undefined,
			column: "side",
			card: time,
		},
		{
			id: "supplier-costs",
			empty: !costs.costs.length,
			add: { label: m.orders_add_supplier_cost(), icon: ReceiptIcon },
			follow: { refresh: () => getSupplierCosts(params.number).refresh() },
			card: supplierCosts,
		},
		{ id: "history", empty: !history.length, card: equipmentHistory },
	]}
>
	{#snippet badges()}
		<OrderStatus {order} />
		<OrderTags tags={data.tags} />
		<EnumBadge display={orderPriorityDisplay} value={order.priority} />
		<TypeLabel type={order.type} />
	{/snippet}

	{#snippet summary()}
		<OrderProgress {order}>
			{#if isAwaitingAcceptance(order.status)}
				<AcceptanceActions {order} {engineers} bind:this={acceptance} />
			{/if}
		</OrderProgress>
	{/snippet}

	{#snippet main()}
		{#if data.request}
			<AcceptanceCard
				{order}
				request={data.request}
				onaccept={(visit) => acceptance?.propose(visit)}
			/>
		{/if}
		{#if isDoneOrder(order.status)}
			<ErrorBoundary name="work-check">
				<WorkCheckCard number={order.number} workPerformed={data.workPerformed} />
				{#snippet pending()}
					<AssistantThinking title={m.orders_check_title()} />
				{/snippet}
			</ErrorBoundary>
		{:else if data.workPerformed}
			<Card.Root><Card.Content><WorkPerformed text={data.workPerformed} /></Card.Content></Card.Root
			>
		{/if}
		<JobDetails {order} site={data.sites[0]} contact />
		<OrderLinesCard {order} totals={data.totals} />
		<UnitsCard {order} />
	{/snippet}

	{#snippet side()}
		<ScheduleCard {order} />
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
			choices={editable ? engineers : undefined}
			job={span && spanLength(span) > 1 ? span : undefined}
			crew={data.crew}
		/>
	{/snippet}
</RecordPage>
