<script lang="ts">
	import { resolve } from "$app/paths";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import ImageIcon from "@lucide/svelte/icons/image";
	import MessageSquareIcon from "@lucide/svelte/icons/message-square";
	import ReceiptIcon from "@lucide/svelte/icons/receipt";

	import { isGone } from "#lib/activity/index.ts";
	import {
		onRecordChange,
		refreshOnRecordChange,
	} from "#lib/components/activity/change-feed.svelte.ts";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import RecordPage from "#lib/components/record-page.svelte";
	import { CustomerCard, SiteCard } from "#lib/customers/components.ts";
	import { isAwaitingAcceptance, isDoneOrder } from "#lib/models.ts";
	import {
		AcceptanceActions,
		AcceptanceCard,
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
		WorkReport,
	} from "#lib/orders/components.ts";
	import { points } from "#lib/orders/extensions.ts";
	import {
		mayAddPhotos,
		mayDeleteOrder,
		mayEditOrder,
		orderPriorityDisplay,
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

	let accepting = $state(false);

	// Live: the first message, document or cost added elsewhere brings its card, which isn't there yet
	// to follow the changes itself.
	refreshOnRecordChange(
		() => !thread.messages.length && { type: "order", id: order.id, stream: "thread" },
		() => getOfficeThread(params.number).refresh(),
	);
	onRecordChange(
		() => ({ type: "order", id: order.id }),
		(change) => {
			// The user's own are here already, with what they saved: asked for again beside that, the page
			// would briefly mix the order from before and after it.
			if (change?.mine || isGone(change?.action)) return;
			if (!documents.documents.length) void getOrderDocuments(params.number).refresh();
			if (!costs.costs.length) void getSupplierCosts(params.number).refresh();
		},
	);
</script>

<!-- The cards that may be empty. -->
{#snippet messages()}<OrderThread number={order.number} />{/snippet}
{#snippet orderDocuments()}<OrderDocuments number={order.number} office />{/snippet}
{#snippet supplierCosts(adding: boolean)}
	<SupplierCostsCard number={order.number} {adding} />
{/snippet}
{#snippet photos()}
	<OrderPhotosCard
		orderId={order.id}
		photos={data.photos}
		canAdd={mayAddPhotos("office", order.status)}
		description={m.orders_photos_description()}
	/>
{/snippet}
{#snippet equipmentHistory()}
	<EquipmentHistoryCard units={order.units} {history} />
{/snippet}
{#snippet time(adding: boolean)}
	<TimeCard {order} entries={data.time} canAdd={editable} {engineers} {adding} />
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
			card: messages,
		},
		{
			id: "documents",
			empty: !documents.documents.length,
			add: { label: m.orders_add_document(), icon: FileTextIcon },
			card: orderDocuments,
		},
		{
			id: "photos",
			empty: !data.photos.length,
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
				<AcceptanceActions {order} bind:accepting />
			{/if}
		</OrderProgress>
	{/snippet}

	{#snippet main()}
		{#if data.request}
			<AcceptanceCard {order} request={data.request} onaccept={() => (accepting = true)} />
		{/if}
		{#if isDoneOrder(order.status)}
			<WorkCheckCard number={order.number} />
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
			notes={data.notes}
			signoff={data.signoff}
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
		/>
	{/snippet}
</RecordPage>
