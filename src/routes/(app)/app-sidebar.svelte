<!--
	@component
	The office's navigation (`NavSidebar`): the organization at the top, the core's sections and the
	tenant's modules' among them (`office-nav.ts`), Orders with the count of reports awaiting acceptance,
	and the user's menu at the bottom.
-->
<script lang="ts">
	import { getCurrentTenant } from "#lib/auth/session.remote.ts";
	import { formatNumber } from "#lib/i18n/index.ts";
	import NavSidebar from "#lib/shells/nav-sidebar.svelte";

	import { officeNav } from "../office/office-nav.ts";
	import { watchShell } from "../office/shell.remote.ts";
	import OrganizationSwitcher from "./organization-switcher.svelte";
	import UserMenu from "./user-menu.svelte";

	const tenant = $derived(await getCurrentTenant());
	// The orders customers reported in their portal that wait for a planner, on Orders' badge: the
	// shell's live counts, which the header's bell shares (one stream).
	const shell = watchShell();
	const awaiting = $derived(shell.current?.awaiting);

	const groups = $derived(officeNav(tenant.modules));
</script>

<!-- Sections stay current on their sub-pages, e.g. Orders on an order's detail page. -->
<NavSidebar {groups}>
	{#snippet header()}
		<OrganizationSwitcher />
	{/snippet}
	{#snippet badge(item)}
		{#if item.id === "orders" && awaiting}
			<Sidebar.MenuBadge
				data-awaiting-acceptance
				title={m.orders_awaiting_badge({ count: formatNumber(awaiting) })}
			>
				{formatNumber(awaiting)}
			</Sidebar.MenuBadge>
		{/if}
	{/snippet}
	{#snippet footer()}
		<UserMenu />
	{/snippet}
</NavSidebar>
