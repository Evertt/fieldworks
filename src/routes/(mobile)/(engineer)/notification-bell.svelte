<!--
	@component
	The engineer portal's bell: orders assigned or planned to the engineer, moved, taken off them, or
	cancelled or deleted while theirs. Its dot's count and what was marked seen are
	the layout's, which stays while the pages' app bars come and go. Each entry links to its order's page
	in the portal while the order is theirs.
-->
<script lang="ts">
	import { browser } from "$app/env";
	import { resolve } from "$app/paths";
	import type { ComponentProps } from "svelte";

	import NotificationBell from "#lib/components/notifications/notification-bell.svelte";

	import { getMyNotifications, markNotificationsSeen } from "./notifications.remote.ts";

	let {
		unread,
		markedUpTo = $bindable(),
	}: Pick<ComponentProps<typeof NotificationBell>, "unread" | "markedUpTo"> = $props();

	/** The tray, read afresh. */
	async function load() {
		const tray = getMyNotifications();
		await tray.refresh();
		return await tray;
	}
</script>

<NotificationBell
	{unread}
	bind:markedUpTo
	{load}
	markSeen={(upToId) => markNotificationsSeen(upToId)}
	empty={m.common_notifications_none_engineer()}
	boundary={() => (browser ? document.querySelector(".phone-shell") : null)}
	href={(entry, link) =>
		link.type === "order" && entry.link
			? resolve("/(mobile)/(engineer)/my/[number]", { number: entry.link })
			: null}
/>
