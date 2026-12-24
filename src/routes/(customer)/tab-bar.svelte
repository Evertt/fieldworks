<!--
	@component
	The customer portal's tab bar (`../tab-bar.svelte`): Home, Orders, Scan (in
	the middle, raised, the camera's QR scanner), Equipment and More (the tenant's modules' pages,
	the language and appearance, and signing out). The tab of the page shown is marked: a page under
	a tab (an order, a unit, a location) marks its tab, a module's page marks More.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import BuildingIcon from "@lucide/svelte/icons/building-2";
	import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import HouseIcon from "@lucide/svelte/icons/house";
	import ScanLineIcon from "@lucide/svelte/icons/scan-line";

	import TabBar, { type Tab } from "../tab-bar.svelte";

	const home = resolve("/(customer)/portal");
	const tabs = $derived<Tab[]>([
		{
			id: "home",
			label: m.client_nav_home(),
			href: home,
			icon: HouseIcon,
			current: page.url.pathname === home || page.url.pathname.startsWith(`${home}/report`),
		},
		{
			id: "orders",
			label: m.client_nav_orders(),
			href: resolve("/(customer)/portal/orders"),
			icon: ClipboardListIcon,
			current: page.url.pathname.startsWith(`${home}/orders`),
		},
		{
			id: "scan",
			label: m.common_scan_tab(),
			href: resolve("/(customer)/portal/scan"),
			icon: ScanLineIcon,
			// The camera: the app's main way in, a unit's code.
			raised: true,
			current: page.url.pathname.startsWith(`${home}/scan`),
		},
		{
			id: "equipment",
			label: m.client_tab_equipment(),
			href: resolve("/(customer)/portal/equipment"),
			icon: BuildingIcon,
			current:
				page.url.pathname.startsWith(`${home}/equipment`) ||
				page.url.pathname.startsWith(`${home}/locations`),
		},
		{
			id: "more",
			label: m.client_tab_more(),
			href: resolve("/(customer)/portal/more"),
			icon: EllipsisIcon,
			// Its own page, and the modules' pages, which are outside `/portal`.
			current: page.url.pathname.startsWith(`${home}/more`) || !page.url.pathname.startsWith(home),
		},
	]);
</script>

<TabBar label={m.client_nav_label()} {tabs} />
