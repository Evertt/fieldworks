<!--
	@component
	The planner's shell for a phone (`../../phone-shell.svelte`): what the mobile app opens for an office
	member, with a tab bar for what's to do, today's work, searching, the customers and the rest of the
	office (More).
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import CalendarIcon from "@lucide/svelte/icons/calendar-days";

	import { getCurrentTenant, getCurrentUser } from "#lib/auth/session.remote.ts";
	import BugReportButton from "#lib/bug-reports/bug-report-button.svelte";
	import { watchTenantChanges } from "#lib/components/activity/activity.remote.ts";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";
	import { provideUndo } from "#lib/components/undo/undo-toast.ts";
	import { provideOrderDrafts } from "#lib/orders/index.ts";
	import { useTenantOrderTypes } from "#lib/shells/tenant-order-types.ts";

	import { undo } from "../../(app)/undo.remote.ts";
	import { getViewAs } from "../../demo.remote.ts";
	import Search from "../../office/planner-search.svelte";
	import TabBar from "../../office/planner-tab-bar.svelte";
	import PhoneShell from "../../phone-shell.svelte";
	import type { LayoutProps } from "./$types";
	import NotificationBell from "./notification-bell.svelte";

	let { children }: LayoutProps = $props();

	provideChangeFeed(watchTenantChanges);
	provideUndo(undo);
	provideOrderDrafts();

	const orderTypes = useTenantOrderTypes();
	// The tenant's query leads who isn't of the office to their own portal.
	const [me, , , viewAs] = $derived(
		await Promise.all([getCurrentUser(), getCurrentTenant(), orderTypes, getViewAs()]),
	);

	const home = resolve("/(mobile)/(planner)/planner");
</script>

<PhoneShell
	group="/(mobile)/(planner)"
	caption={m.portal_planner_caption()}
	{home}
	icon={CalendarIcon}
	{me}
	{viewAs}
	other={me.engineer
		? { label: m.portal_title(), href: resolve("/(mobile)/(engineer)/my") }
		: undefined}
	{children}
>
	{#snippet actions()}
		<Search />
		<NotificationBell />
		<BugReportButton compact whileActive />
	{/snippet}
	{#snippet foot()}
		<TabBar />
	{/snippet}
</PhoneShell>
