<!--
	@component
	The planner's shell for a phone (`../phone-shell.svelte`): what the mobile app opens for an office
	member, with a tab bar for what's to do, today's work, searching and the customers. The office app
	is there for real work at a desk.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import BuildingIcon from "@lucide/svelte/icons/building-2";
	import CalendarIcon from "@lucide/svelte/icons/calendar-days";
	import InboxIcon from "@lucide/svelte/icons/inbox";
	import SearchIcon from "@lucide/svelte/icons/search";

	import { getCurrentTenant, getCurrentUser } from "#lib/auth/session.remote.ts";
	import { watchTenantChanges } from "#lib/components/activity/activity.remote.ts";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";
	import { provideUndo } from "#lib/components/undo/undo-toast.ts";

	import { undo } from "../(app)/undo.remote.ts";
	import { getViewAs } from "../demo.remote.ts";
	import PhoneShell from "../phone-shell.svelte";
	import TabBar, { type Tab } from "../tab-bar.svelte";
	import { useTenantOrderTypes } from "../tenant-order-types.ts";
	import type { LayoutProps } from "./$types";
	import NotificationBell from "./notification-bell.svelte";

	let { children }: LayoutProps = $props();

	provideChangeFeed(watchTenantChanges);
	provideUndo(undo);

	const orderTypes = useTenantOrderTypes();
	// The tenant's query leads who isn't of the office to their own portal.
	const [me, , , viewAs] = $derived(
		await Promise.all([getCurrentUser(), getCurrentTenant(), orderTypes, getViewAs()]),
	);

	const home = resolve("/(planner)/planner");
	const path = $derived(page.url.pathname);
	/** A page under a tab marks it; an order's page is reached from any, and marks none. */
	const under = (href: string) => path === href || path.startsWith(`${href}/`);
	const day = resolve("/(planner)/planner/day");
	const search = resolve("/(planner)/planner/search");
	const customers = resolve("/(planner)/planner/customers");
	const tabs = $derived<Tab[]>([
		{
			id: "to-do",
			label: m.portal_planner_to_do(),
			href: home,
			icon: InboxIcon,
			current: path === home,
		},
		{
			id: "day",
			label: m.portal_planner_day(),
			href: day,
			icon: CalendarIcon,
			current: under(day),
		},
		{
			id: "search",
			label: m.portal_planner_search(),
			href: search,
			icon: SearchIcon,
			current: under(search),
		},
		{
			id: "customers",
			label: m.customers_title(),
			href: customers,
			icon: BuildingIcon,
			current: under(customers),
		},
	]);
</script>

<PhoneShell
	group="/(planner)"
	caption={m.portal_planner_caption()}
	{home}
	icon={CalendarIcon}
	{me}
	{viewAs}
	other={me.engineer ? { label: m.portal_title(), href: resolve("/(field)/my") } : undefined}
	{children}
>
	{#snippet actions()}
		<NotificationBell />
	{/snippet}
	{#snippet foot()}
		<TabBar label={m.portal_planner_title()} {tabs} />
	{/snippet}
</PhoneShell>
