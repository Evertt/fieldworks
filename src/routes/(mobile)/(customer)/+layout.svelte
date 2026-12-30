<!--
	@component
	The customer portal's shell (`#lib/shells/phone-shell.svelte`), a phone app as the engineer
	portal's: with the bell in each page's app bar, which also titles the browser's tab, and its tabs
	(Home, Orders, Scan, Equipment and More, where the modules' pages are) at its foot.
-->
<script lang="ts">
	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PhoneShell from "#lib/shells/phone-shell.svelte";
	import { useTenantOrderTypes } from "#lib/shells/tenant-order-types.ts";

	import { getViewAs } from "../../demo.remote.ts";
	import PhoneControls from "../../phone-controls.svelte";
	import type { LayoutProps } from "./$types";
	import NotificationBell from "./notification-bell.svelte";
	import { getPortalUnreadNotifications } from "./notifications.remote.ts";
	import { watchPortalChanges } from "./portal/customer.remote.ts";
	import TabBar from "./tab-bar.svelte";

	let { children }: LayoutProps = $props();

	// One feed of the changes to the customer's records for the tab, which the pages follow.
	provideChangeFeed(watchPortalChanges);

	// The bell's count, kept here while the pages, each with an app bar and its bell, change.
	const unread = getPortalUnreadNotifications();
	let markedUpTo = $state(0);
	// Its notifications are about orders.
	refreshOnActivity(() => unread.refresh(), { types: ["order"] });

	const orderTypes = useTenantOrderTypes();

	const [me, , viewAs] = $derived(await Promise.all([getCurrentUser(), orderTypes, getViewAs()]));
</script>

<PhoneShell
	group="/(mobile)/(customer)"
	caption={m.client_frame_caption()}
	tabTitle={(title) => `${title} · ${m.client_title()}`}
	data-customer-portal
	{children}
>
	{#snippet controls()}
		<PhoneControls {me} {viewAs}>
			<NotificationBell unread={unread.current} bind:markedUpTo />
		</PhoneControls>
	{/snippet}
	{#snippet tabs()}
		<TabBar />
	{/snippet}
</PhoneShell>
