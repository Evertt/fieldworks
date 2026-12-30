<!--
	@component
	The planner's bell: the office's notifications (`../../office/shell.remote.ts`), kept inside the phone,
	each linking to its order's page for a phone. Its dot's count and what was marked seen are the
	layout's, which stays while the pages' app bars come and go.
-->
<script lang="ts">
	import { browser } from "$app/env";
	import { resolve } from "$app/paths";
	import type { ComponentProps } from "svelte";

	import NotificationBell from "#lib/components/notifications/notification-bell.svelte";

	import { getNotifications, markNotificationsSeen } from "../../office/shell.remote.ts";

	let {
		unread,
		markedUpTo = $bindable(),
	}: Pick<ComponentProps<typeof NotificationBell>, "unread" | "markedUpTo"> = $props();

	/** The tray, read afresh. */
	async function load() {
		const tray = getNotifications();
		await tray.refresh();
		return await tray;
	}
</script>

<NotificationBell
	{unread}
	bind:markedUpTo
	{load}
	markSeen={(upToId) => markNotificationsSeen(upToId)}
	empty={m.common_notifications_none_office()}
	boundary={() => (browser ? document.querySelector(".phone-shell") : null)}
	href={(_entry, link) =>
		link.type === "order" && link.label
			? resolve("/(mobile)/(planner)/planner/[number]", { number: link.label })
			: null}
/>
