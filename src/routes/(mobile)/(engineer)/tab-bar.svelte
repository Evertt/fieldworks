<!--
	@component
	The engineer portal's tab bar (`#lib/shells/tab-bar.svelte`): their work, the pages of the tenant's modules
	(their hours, their trips) and the camera's QR scanner. A job, a unit or a location is under
	their work.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
	import ScanLineIcon from "@lucide/svelte/icons/scan-line";

	import TabBar, { type Tab, under } from "#lib/shells/tab-bar.svelte";

	import { portalModulePages } from "../../module-pages.ts";

	let { tenantModules }: { tenantModules: readonly string[] } = $props();

	const home = resolve("/(mobile)/(engineer)/my");
	const scan = resolve("/(mobile)/(engineer)/my/scan");

	const tabs = $derived<Tab[]>([
		{
			id: "work",
			label: m.portal_title(),
			href: home,
			icon: ClipboardListIcon,
			current: under(home) && !under(scan),
		},
		...portalModulePages("engineer", tenantModules).map(({ id, label, icon, route }) => ({
			id,
			label: label(),
			icon,
			href: resolve(route),
		})),
		{ id: "scan", label: m.common_scan_tab(), href: scan, icon: ScanLineIcon, apart: true },
	]);
</script>

<TabBar label={m.portal_tabs()} {tabs} />
