<!--
	@component
	The office's bell, which also links to the activity log. The planner's pages have their own
	(`../(mobile)/(planner)/notification-bell.svelte`), with the same counts and tray.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import NotificationBell from "#lib/components/notifications/notification-bell.svelte";

	import { getNotifications, markNotificationsSeen, watchShell } from "../(app)/shell.remote.ts";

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
	allHref={resolve("/(app)/activity")}
/>
