<!--
	@component
	The engineer portal's shell (`#lib/shells/phone-shell.svelte`), made for a phone in the field: with
	the bell in each page's app bar, and its tabs (their work, the modules' pages, the QR scanner) at its foot.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { getCurrentUser, getTenantModules } from "#lib/auth/session.remote.ts";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PhoneShell from "#lib/shells/phone-shell.svelte";
	import { useTenantOrderTypes } from "#lib/shells/tenant-order-types.ts";

	import { getViewAs } from "../../demo.remote.ts";
	import PhoneControls from "../../phone-controls.svelte";
	import type { LayoutProps } from "./$types";
	import { watchFieldChanges } from "./my/engineer.remote.ts";
	import { provideTravel } from "./my/travel-assistance.svelte.ts";
	import NoteOutbox from "./note-outbox.svelte";
	import NotificationBell from "./notification-bell.svelte";
	import { getMyUnreadNotifications } from "./notifications.remote.ts";
	import TabBar from "./tab-bar.svelte";

	let { children }: LayoutProps = $props();

	// One feed of the changes to the engineer's orders and units for the tab, which their cards follow.
	provideChangeFeed(watchFieldChanges);
	const account = getCurrentUser();
	provideTravel(() => account.current?.noteOwner);

	// The bell's count, kept here while the pages, each with an app bar and its bell, change.
	const unread = getMyUnreadNotifications();
	let markedUpTo = $state(0);
	// Modules also notify engineers about records they may read.
	refreshOnActivity(() => unread.refresh());

	const orderTypes = useTenantOrderTypes();

	// The engineer by their name as the tenant knows them (their record's).
	const [me, , viewAs, tenantModules] = $derived(
		await Promise.all([account, orderTypes, getViewAs(), getTenantModules()]),
	);
</script>

<PhoneShell group="/(mobile)/(engineer)" caption={m.portal_frame_caption()} {children}>
	{#snippet controls()}
		<PhoneControls
			{me}
			{viewAs}
			other={me.plans
				? { label: m.portal_planner_title(), href: resolve("/(mobile)/(planner)/planner") }
				: undefined}
		>
			<NotificationBell unread={unread.current} bind:markedUpTo />
		</PhoneControls>
	{/snippet}
	{#snippet tabs()}
		<TabBar {tenantModules} />
	{/snippet}
	{#snippet banner()}
		{#if __MOBILE_BACKEND__ && me.noteOwner}{#key me.noteOwner}<NoteOutbox
					owner={me.noteOwner}
				/>{/key}{/if}
	{/snippet}
</PhoneShell>
