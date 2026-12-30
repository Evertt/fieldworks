<!--
	The planner's More tab: the QR scanner and every section of the office, as its sidebar has them
	(`office-nav.ts`), with the settings for who manages the organization.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import ScanLineIcon from "@lucide/svelte/icons/scan-line";
	import SettingsIcon from "@lucide/svelte/icons/settings";

	import { isManager } from "#lib/auth/index.ts";
	import { getCurrentTenant } from "#lib/auth/session.remote.ts";
	import { formatNumber } from "#lib/i18n/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";
	import PhoneLinks from "#lib/shells/phone-links.svelte";

	import { officeNav } from "../../../../office/office-nav.ts";
	import { watchShell } from "../../../../office/shell.remote.ts";

	const tenant = $derived(await getCurrentTenant());
	const shell = watchShell();
	const awaiting = $derived(shell.current?.awaiting);

	const groups = $derived(
		officeNav(tenant.modules).map(({ label, items }) => ({
			label: label ?? m.portal_planner_tab_more(),
			entries: items.map(({ id, title, href, icon }) => ({ id, label: title, href, icon })),
		})),
	);
	const tools = $derived([
		{
			id: "scan",
			label: m.common_scan_title(),
			href: resolve("/(mobile)/(planner)/planner/scan"),
			icon: ScanLineIcon,
		},
		...(isManager(tenant.roles)
			? [
					{
						id: "settings",
						label: m.common_organization_settings(),
						href: resolve("/(app)/settings"),
						icon: SettingsIcon,
					},
				]
			: []),
	]);
</script>

<svelte:head>
	<title>{m.portal_planner_tab_more()}</title>
</svelte:head>

<AppBar title={m.portal_planner_tab_more()} />

{#each groups as group (group.label)}
	<PhoneLinks title={group.label} entries={group.entries}>
		{#snippet badge({ id })}
			{#if id === "orders" && awaiting}
				<Badge
					variant="secondary"
					aria-label={m.orders_awaiting_badge({ count: formatNumber(awaiting) })}
				>
					{formatNumber(awaiting)}
				</Badge>
			{/if}
		{/snippet}
	</PhoneLinks>
{/each}
<PhoneLinks title={tenant.name} entries={tools} />
