<!--
	@component
	The planner's shell for a phone (`../phone-shell.svelte`): what the mobile app opens for an office
	member, with a tab bar for what's to do, today's work, searching and the customers. The office app
	is there for real work at a desk.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import BuildingIcon from "@lucide/svelte/icons/building-2";
	import CalendarIcon from "@lucide/svelte/icons/calendar-days";
	import InboxIcon from "@lucide/svelte/icons/inbox";
	import SearchIcon from "@lucide/svelte/icons/search";
	import type { Component } from "svelte";

	import { getCurrentTenant, getCurrentUser } from "#lib/auth/session.remote.ts";
	import { watchTenantChanges } from "#lib/components/activity/activity.remote.ts";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";
	import { provideUndo } from "#lib/components/undo/undo-toast.ts";

	import { undo } from "../(app)/undo.remote.ts";
	import { getViewAs } from "../demo.remote.ts";
	import PhoneShell from "../phone-shell.svelte";
	import { useTenantOrderTypes } from "../tenant-order-types.ts";
	import type { LayoutProps } from "./$types";
	import NotificationBell from "./notification-bell.svelte";

	let { children }: LayoutProps = $props();

	provideChangeFeed(watchTenantChanges);
	provideUndo(undo);

	const orderTypes = useTenantOrderTypes();
	// The tenant's query leads who isn't of the office to their own portal.
	const [me, , , viewAs] = $derived(
		await Promise.all([getCurrentUser(), getCurrentTenant(), orderTypes, getViewAs()]),
	);

	const home = resolve("/(planner)/planner");
	const tabs = $derived<{ label: string; href: string; icon: Component; under?: string }[]>([
		{ label: m.portal_planner_to_do(), href: home, icon: InboxIcon },
		{
			label: m.portal_planner_day(),
			href: resolve("/(planner)/planner/day"),
			icon: CalendarIcon,
		},
		{
			label: m.portal_planner_search(),
			href: resolve("/(planner)/planner/search"),
			icon: SearchIcon,
		},
		{
			label: m.customers_title(),
			href: resolve("/(planner)/planner/customers"),
			icon: BuildingIcon,
		},
	]);
	/** A page under a tab marks it; an order's page is reached from any, and marks none. */
	const current = $derived(
		tabs.findLast(({ href }) =>
			href === home ? page.url.pathname === home : page.url.pathname.startsWith(href),
		)?.href,
	);
</script>

<PhoneShell
	group="/(planner)"
	caption={m.portal_planner_caption()}
	{home}
	icon={CalendarIcon}
	{me}
	{viewAs}
	other={me.engineer ? { label: m.portal_title(), href: resolve("/(field)/my") } : undefined}
	{children}
>
	{#snippet actions()}
		<NotificationBell />
	{/snippet}
	{#snippet foot()}
		<nav
			class="sticky bottom-0 z-20 border-t bg-card/95 pb-(--safe-area-bottom) backdrop-blur"
			aria-label={m.portal_planner_title()}
		>
			<ul class="grid grid-cols-4">
				{#each tabs as tab (tab.href)}
					<li class="flex">
						<a
							href={tab.href}
							aria-current={tab.href === current ? "page" : undefined}
							class={[
								"flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 pt-1.5 pb-1 text-[0.6875rem] leading-none font-medium outline-none focus-visible:bg-muted",
								tab.href === current ? "text-primary" : "text-muted-foreground",
							]}
						>
							<tab.icon
								class="size-6"
								aria-hidden="true"
								strokeWidth={tab.href === current ? 2.25 : 1.75}
							/>
							<span class="max-w-full truncate">{tab.label}</span>
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	{/snippet}
</PhoneShell>
