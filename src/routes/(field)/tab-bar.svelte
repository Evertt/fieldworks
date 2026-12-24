<!--
	@component
	The engineer portal's tab bar (`../tab-bar.svelte`): their work, the pages of the tenant's modules
	(their hours, their trips) and the camera's QR scanner. A job, a unit or a location is under
	their work.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
	import ScanLineIcon from "@lucide/svelte/icons/scan-line";

	import { type AppModule, modulePages, modules } from "#lib/modules/manifests.ts";

	import TabBar, { type Tab } from "../tab-bar.svelte";

	let { tenantModules }: { tenantModules: readonly string[] } = $props();

	const path = $derived(page.url.pathname);
	const home = resolve("/(field)/my");
	const scan = resolve("/(field)/my/scan");

	const moduleTabs = $derived(
		(modules as readonly AppModule[]).flatMap(({ id, field }): Tab[] => {
			const route = modulePages[id].field;
			if (!field || !route || !tenantModules.includes(id)) return [];
			const href = resolve(route);
			return [{ id, label: field.label(), href, icon: field.icon, current: path.startsWith(href) }];
		}),
	);
	const tabs = $derived<Tab[]>([
		{
			id: "work",
			label: m.portal_title(),
			href: home,
			icon: ClipboardListIcon,
			current: path === home || (path.startsWith(`${home}/`) && path !== scan),
		},
		...moduleTabs,
		{
			id: "scan",
			label: m.common_scan_tab(),
			href: scan,
			icon: ScanLineIcon,
			current: path === scan,
		},
	]);
</script>

<TabBar label={m.portal_tabs()} {tabs} />
