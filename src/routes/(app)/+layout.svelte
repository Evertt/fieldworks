<!--
	@component
	The app shell (sidebar and header) for everything behind the login. In the mobile app, where the
	office starts in the planner's pages, it has their header and their tab bar instead: the More tab
	leads to what the sidebar has.
-->
<script lang="ts">
	import { type Component, onMount } from "svelte";

	import { getCurrentTenant } from "#lib/auth/session.remote.ts";
	import { watchTenantChanges } from "#lib/components/activity/activity.remote.ts";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";
	import { providePhoneBar } from "#lib/components/phone-bar.svelte.ts";
	import { showRecordPreviews } from "#lib/components/record-link/previews.ts";
	import UndoShortcut from "#lib/components/undo/undo-shortcut.svelte";
	import { provideUndo, showOpenOffers } from "#lib/components/undo/undo-toast.ts";
	import NavigationSkeleton from "#lib/shells/navigation-skeleton.svelte";
	import { useTenantOrderTypes } from "#lib/shells/tenant-order-types.ts";

	import PlannerTabBar from "../office/planner-tab-bar.svelte";
	import { getOpenOffers, undo } from "../office/undo.remote.ts";
	import type { LayoutProps } from "./$types";
	import AppHeader from "./app-header.svelte";
	import AppSidebar from "./app-sidebar.svelte";
	import MobileHeader from "./mobile-header.svelte";
	import PageSkeleton from "./page-skeleton.svelte";
	import { loadModuleSkeletons } from "./page-skeleton.ts";
	import { connectSwrWorker } from "./swr-worker.ts";

	let { children }: LayoutProps = $props();

	// The office's links to orders, customers, units and engineers show a hover card of the record.
	showRecordPreviews();

	// One feed of the tenant's changes for the tab, which the pages' records follow.
	provideChangeFeed(watchTenantChanges);

	// Undo on the toast of a change, and again after a reload for what can still be undone.
	provideUndo(undo);
	onMount(() => {
		const sentAt = Date.now();
		const open = getOpenOffers();
		// Asked afresh: an earlier visit's answer counts from then. Without an answer, nothing is
		// offered again.
		void open.refresh().then(
			() => open.current && showOpenOffers(open.current, sentAt),
			() => {},
		);
	});

	// The mobile app's header, which the pages title.
	const bar = providePhoneBar();

	const orderTypes = useTenantOrderTypes();

	// Before any office page loads: sends field engineers who navigate here to their portal. Read
	// once, not as a `$derived`: a refresh of the tenant must not hold up the shell.
	const [tenant] = await Promise.all([getCurrentTenant(), orderTypes]);
	const moduleIds = tenant.modules;

	// The service worker that answers queries from its cache (see `swr-worker.ts`).
	connectSwrWorker(tenant);

	/**
	 * The skeletons of the tenant's modules' pages, by route id, loaded once the shell has mounted.
	 * A plain `Map`: the overlay is made anew for each navigation, so it reads what's there then.
	 */
	const skeletons = new Map<string, Component>();
	onMount(() => {
		void loadModuleSkeletons(moduleIds).then((loaded) => {
			for (const [routeId, skeleton] of loaded) skeletons.set(routeId, skeleton);
		});
	});
</script>

<UndoShortcut />

<!-- A list page whose table fills the viewport (see `data-table.svelte`) is as high as the screen,
	and scrolls itself only if it can't shrink enough. On paper only the page: no sidebar, no header
	(see `app-header.svelte`), and no flex layout, which breaks pages badly and keeps a sheet's named
	@page (`<PrintSheet>`) from applying. -->
<Sidebar.Provider
	class="print:block print:min-h-0 desktop:has-data-fill-viewport:h-svh print:[&>[data-slot=sidebar]]:hidden"
>
	{#if !__MOBILE_BACKEND__}
		<AppSidebar />
	{/if}
	<!-- min-w-0 lets wide tables scroll inside the page instead of widening it. -->
	<Sidebar.Inset class="min-w-0 print:block desktop:has-data-fill-viewport:overflow-y-auto">
		{#if __MOBILE_BACKEND__}
			<MobileHeader {bar} />
		{:else}
			<AppHeader />
		{/if}
		<!-- Shrinks to the screen's height, but not below what its table needs at least (a table that
			fills the viewport counts as only its minimum height), so the page scrolls instead and keeps
			its padding under the table. Isolated, so nothing in the page, nor the skeleton over it, covers
			the app's header and tab bar. -->
		<div
			class="relative isolate flex min-h-0 flex-1 flex-col gap-6 p-4 md:p-6 print:block desktop:has-[[data-slot=data-table][data-fill-viewport]]:min-h-auto"
		>
			{@render children()}
			<NavigationSkeleton group="/(app)" class="p-4 md:p-6">
				{#snippet skeleton(routeId)}
					<PageSkeleton {routeId} {skeletons} />
				{/snippet}
			</NavigationSkeleton>
		</div>
		{#if __MOBILE_BACKEND__}
			<PlannerTabBar />
		{/if}
	</Sidebar.Inset>
</Sidebar.Provider>
