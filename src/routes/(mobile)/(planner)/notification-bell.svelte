<!--
	@component
	The planner's bell on a phone: the office's own notifications (`../../(app)/shell.remote.ts`), each
	order's leading to its page here.
-->
<script lang="ts">
	import { browser } from "$app/env";
	import { resolve } from "$app/paths";

	import NotificationBell from "#lib/components/notifications/notification-bell.svelte";

	import { getNotifications, markNotificationsSeen, watchShell } from "../../(app)/shell.remote.ts";

	const shell = watchShell();

	/** The tray, read afresh. */
	async function load() {
		const tray = getNotifications();
		await tray.refresh();
		return await tray;
	}
</script>

<NotificationBell
	unread={shell.current?.notifications}
	{load}
	markSeen={(upToId) => markNotificationsSeen(upToId)}
	empty={m.common_notifications_none_office()}
	boundary={() => (browser ? document.querySelector(".phone-shell") : null)}
	href={(_entry, link) =>
		link.type === "order" && link.label
			? resolve("/(mobile)/(planner)/planner/[number]", { number: link.label })
			: null}
/>
