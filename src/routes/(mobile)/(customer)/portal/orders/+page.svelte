<!--
	The customer's orders in the portal, the Orders tab, newest first: those still to be done (also
	not accepted yet), the done ones, or all of them (`?show=`), as a list of rows.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import CalendarDaysIcon from "@lucide/svelte/icons/calendar-days";
	import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import FilterChips from "#lib/components/filter-chips.svelte";
	import { isDoneOrder, type OrderStatus, pendingOrderStatuses } from "#lib/models.ts";
	import { isOneOf } from "#lib/one-of.ts";
	import AppBar from "#lib/shells/app-bar.svelte";

	import { getPortalOrders } from "../customer.remote.ts";
	import OrderList from "../order-list.svelte";

	const orders = $derived(await getPortalOrders());

	// Live: a planner accepting, rejecting or planning a report shows without a reload.
	refreshOnActivity(() => getPortalOrders().refresh(), {
		types: ["order", "equipment", "site", "location"],
	});

	const tabs = {
		open: {
			label: m.client_orders_open,
			keep: (status: OrderStatus) => isOneOf(pendingOrderStatuses, status),
		},
		done: { label: m.client_orders_done, keep: isDoneOrder },
		all: { label: m.client_orders_all, keep: () => true },
	};
	type Tab = keyof typeof tabs;

	// The tab is in the URL (`?show=done`, none for the open ones), so back, forward and a reload
	// keep it.
	const tab = $derived.by((): Tab => {
		const show = page.url.searchParams.get("show");
		return show === "done" || show === "all" ? show : "open";
	});
	const here = resolve("/(mobile)/(customer)/portal/orders");
	const chips = $derived(
		(Object.keys(tabs) as Tab[]).map((key) => ({
			value: key,
			label: tabs[key].label(),
			count: orders.filter((order) => tabs[key].keep(order.status)).length,
			href: key === "open" ? here : `${here}?show=${key}`,
		})),
	);

	const shown = $derived(orders.filter((order) => tabs[tab].keep(order.status)));
</script>

<AppBar title={m.client_nav_orders()}>
	{#snippet actions()}
		<Button
			variant="ghost"
			size="icon"
			class="rounded-full"
			href={resolve("/(mobile)/(customer)/portal/orders/calendar")}
			aria-label={m.client_calendar()}
		>
			<CalendarDaysIcon class="size-5" />
		</Button>
	{/snippet}
</AppBar>

<FilterChips
	label={m.client_orders_show()}
	options={chips}
	value={tab}
	class="-mx-4 [scrollbar-width:none] flex-nowrap overflow-x-auto px-4 *:shrink-0"
/>

{#if shown.length}
	<OrderList orders={shown} />
{:else}
	<Empty.Root class="rounded-xl border bg-card">
		<Empty.Header>
			<Empty.Media variant="icon"><ClipboardListIcon /></Empty.Media>
			<Empty.Title>{m.client_no_orders()}</Empty.Title>
		</Empty.Header>
	</Empty.Root>
{/if}
