<!--
	@component
	The customer portal's bell: the changes the contact follows of the orders they read (accepted or
	rejected, planned or moved, the engineer on the way, resolved, cancelled). Its dot's count and
	what was marked seen are the layout's, which stays while the pages' app bars come and go. Each entry
	links to its order's page in the portal.
-->
<script lang="ts">
	import { browser } from "$app/env";
	import { resolve } from "$app/paths";
	import type { ComponentProps } from "svelte";

	import NotificationBell from "#lib/components/notifications/notification-bell.svelte";

	import { getPortalNotifications, markPortalNotificationsSeen } from "./notifications.remote.ts";

	let {
		unread,
		markedUpTo = $bindable(),
	}: Pick<ComponentProps<typeof NotificationBell>, "unread" | "markedUpTo"> = $props();

	/** The tray, read afresh. */
	async function load() {
		const tray = getPortalNotifications();
		await tray.refresh();
		return await tray;
	}
</script>

<NotificationBell
	{unread}
	bind:markedUpTo
	{load}
	markSeen={(upToId) => markPortalNotificationsSeen(upToId)}
	empty={m.common_notifications_none_customer()}
	boundary={() => (browser ? document.querySelector(".phone-shell") : null)}
	href={(_entry, link) =>
		link.type === "order" && link.target
			? resolve("/(mobile)/(customer)/portal/orders/[number]", { number: link.target.label })
			: null}
/>
