<!--
	@component
	The planner's tab bar (`#lib/shells/tab-bar.svelte`): what's to do, today's work, the orders, the customers,
	and More, which leads to the rest of the office. In the mobile app it's at the foot of the office's
	pages too (`../(app)/+layout.svelte`), which are under More.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import BuildingIcon from "@lucide/svelte/icons/building-2";
	import CalendarIcon from "@lucide/svelte/icons/calendar-days";
	import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import InboxIcon from "@lucide/svelte/icons/inbox";

	import TabBar, { at, type Tab, under } from "#lib/shells/tab-bar.svelte";

	const home = resolve("/(mobile)/(planner)/planner");
	const more = resolve("/(mobile)/(planner)/planner/more");

	// An order's page is reached from any tab, and marks none.
	const tabs = $derived<Tab[]>([
		{
			id: "to-do",
			label: m.portal_planner_to_do(),
			href: home,
			icon: InboxIcon,
			current: at(home),
		},
		{
			id: "day",
			label: m.portal_planner_day(),
			href: resolve("/(mobile)/(planner)/planner/day"),
			icon: CalendarIcon,
		},
		{
			id: "orders",
			label: m.orders_title(),
			href: resolve("/(mobile)/(planner)/planner/search"),
			icon: ClipboardListIcon,
		},
		{
			id: "customers",
			label: m.customers_title(),
			href: resolve("/(mobile)/(planner)/planner/customers"),
			icon: BuildingIcon,
		},
		{
			id: "more",
			label: m.portal_planner_tab_more(),
			href: more,
			icon: EllipsisIcon,
			current: under(more) || !under(home),
		},
	]);
</script>

<TabBar label={m.portal_planner_title()} {tabs} />
