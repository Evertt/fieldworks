<!--
	@component
	The planner's shell for a phone (`#lib/shells/phone-shell.svelte`): what the mobile app opens for an office
	member, with a tab bar for what's to do, today's work, searching, the customers and the rest of the
	office (More).
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { getCurrentTenant, getCurrentUser } from "#lib/auth/session.remote.ts";
	import { watchTenantChanges } from "#lib/components/activity/activity.remote.ts";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";
	import { provideUndo } from "#lib/components/undo/undo-toast.ts";
	import { provideOrderDrafts } from "#lib/orders/index.ts";
	import PhoneShell from "#lib/shells/phone-shell.svelte";
	import { useTenantOrderTypes } from "#lib/shells/tenant-order-types.ts";

	import { getViewAs } from "../../demo.remote.ts";
	import Search from "../../office/planner-search.svelte";
	import TabBar from "../../office/planner-tab-bar.svelte";
	import { watchShell } from "../../office/shell.remote.ts";
	import { undo } from "../../office/undo.remote.ts";
	import PhoneControls from "../../phone-controls.svelte";
	import type { LayoutProps } from "./$types";
	import NotificationBell from "./notification-bell.svelte";

	let { children }: LayoutProps = $props();

	provideChangeFeed(watchTenantChanges);
	provideUndo(undo);
	provideOrderDrafts();

	// Held here, so its stream stays while the pages, each with an app bar and its bell, change.
	const shell = watchShell();
	let markedUpTo = $state(0);

	const orderTypes = useTenantOrderTypes();
	// The tenant's query leads who isn't of the office to their own portal.
	const [me, , , viewAs] = $derived(
		await Promise.all([getCurrentUser(), getCurrentTenant(), orderTypes, getViewAs()]),
	);
</script>

<PhoneShell group="/(mobile)/(planner)" caption={m.portal_planner_caption()} {children}>
	{#snippet controls()}
		<PhoneControls
			{me}
			{viewAs}
			other={me.engineer
				? { label: m.portal_title(), href: resolve("/(mobile)/(engineer)/my") }
				: undefined}
		>
			<Search />
			<NotificationBell unread={shell.current?.notifications} bind:markedUpTo />
		</PhoneControls>
	{/snippet}
	{#snippet tabs()}
		<TabBar />
	{/snippet}
</PhoneShell>
