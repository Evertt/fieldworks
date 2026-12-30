<!--
	@component
	The office's header: the sidebar's button and the search, then the sync state, the bell and
	"Report a problem". The mobile app has `mobile-header.svelte` instead. The language, theme and mode are in the user's menu (`user-menu.svelte`).
-->
<script lang="ts">
	import BugReportButton from "#lib/bug-reports/bug-report-button.svelte";
	import { useTheme } from "#lib/themes/context.ts";
	import { cn } from "#lib/utils.ts";

	import NotificationBell from "../office/notification-bell.svelte";
	import Search from "../office/search.svelte";
	import SyncIndicator from "./sync-indicator.svelte";

	const theme = useTheme();
</script>

<header
	data-slot="app-header"
	class={cn(
		"flex h-14 shrink-0 items-center gap-2 border-b px-4 print:hidden",
		theme.classes("app-header"),
	)}
>
	<Sidebar.Trigger class="-ml-1" />
	<Search />
	<div class="ml-auto flex items-center gap-1">
		<SyncIndicator />
		<NotificationBell />
		<BugReportButton />
	</div>
</header>
