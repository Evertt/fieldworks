<!--
	@component
	The office's header: the sidebar's button and the search, then the sync state, the bell and
	"Report a problem" (which the mobile app can't send yet: docs/agents/mobile.md). In the app it stays
	at the top, under the phone's status bar. The language, theme and mode are in the user's menu (`user-menu.svelte`).
-->
<script lang="ts">
	import BugReportButton from "#lib/bug-reports/bug-report-button.svelte";
	import { useTheme } from "#lib/themes/context.ts";
	import { cn } from "#lib/utils.ts";

	import NotificationBell from "./notification-bell.svelte";
	import Search from "./search.svelte";
	import SyncIndicator from "./sync-indicator.svelte";

	const theme = useTheme();
</script>

<header
	data-slot="app-header"
	data-app-bar={__MOBILE_BACKEND__ ? "" : undefined}
	class={cn(
		"flex h-[calc(3.5rem+var(--safe-area-top))] shrink-0 items-center gap-2 border-b px-4 pt-(--safe-area-top) print:hidden",
		__MOBILE_BACKEND__ && "sticky top-0 z-20 bg-background",
		theme.classes("app-header"),
	)}
>
	<Sidebar.Trigger class="-ml-1" />
	<Search />
	<div class="ml-auto flex items-center gap-1">
		<SyncIndicator />
		<NotificationBell />
		{#if !__MOBILE_BACKEND__}
			<BugReportButton />
		{/if}
	</div>
</header>
