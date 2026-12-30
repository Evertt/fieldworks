/**
 * The office's sections, for its sidebar (`app-sidebar.svelte`) and its search (`search.svelte`):
 * the core's and the tenant's modules' among them (`placeNav()`), and what can be made in each.
 */
import { resolve } from "$app/paths";
import Building2Icon from "@lucide/svelte/icons/building-2";
import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
import CogIcon from "@lucide/svelte/icons/cog";
import HardHatIcon from "@lucide/svelte/icons/hard-hat";
import HistoryIcon from "@lucide/svelte/icons/history";
import LayoutDashboardIcon from "@lucide/svelte/icons/layout-dashboard";
import SparklesIcon from "@lucide/svelte/icons/sparkles";

import { type AppModule, modulePages, modules } from "#lib/modules/manifests.ts";
import { type CoreNavId, type NavItem, placeNav } from "#lib/modules/nav.ts";
import { m } from "#lib/paraglide/messages.js";

/** The dashboard's page: `/`, but in the mobile app, which starts there itself (`scripts/mobile-routes.ts`). */
export const dashboardHref = __MOBILE_BACKEND__ ? "/dashboard" : resolve("/(app)/(dashboard)");

/** The core's entries; the tenant's modules are placed among them. */
const coreGroups = () =>
	[
		{
			label: m.common_nav_operations(),
			items: [
				{
					id: "dashboard",
					title: m.common_nav_dashboard(),
					href: dashboardHref,
					icon: LayoutDashboardIcon,
					exact: true,
				},
				{
					id: "orders",
					title: m.common_nav_orders(),
					href: resolve("/(app)/orders"),
					icon: ClipboardListIcon,
				},
				{
					id: "assistant",
					title: m.common_nav_assistant(),
					href: resolve("/(app)/assistant"),
					icon: SparklesIcon,
				},
				{
					id: "activity",
					title: m.common_nav_activity(),
					href: resolve("/(app)/activity"),
					icon: HistoryIcon,
				},
			],
		},
		{
			label: m.common_nav_records(),
			items: [
				{
					id: "customers",
					title: m.common_nav_customers(),
					href: resolve("/(app)/customers"),
					icon: Building2Icon,
				},
				{
					id: "equipment",
					title: m.common_nav_equipment(),
					href: resolve("/(app)/equipment"),
					icon: CogIcon,
				},
				{
					id: "engineers",
					title: m.common_nav_engineers(),
					href: resolve("/(app)/engineers"),
					icon: HardHatIcon,
				},
			],
		},
	] satisfies { label: string; items: (NavItem & { id: CoreNavId })[] }[];

/** The sidebar's groups, with the modules in `enabled` that have a section of their own. */
export const officeNav = (enabled: readonly string[]) =>
	placeNav(
		coreGroups(),
		modules.flatMap((module) => {
			const home = modulePages[module.id].home;
			if (!home || !enabled.includes(module.id)) return [];
			return [
				{
					id: module.id,
					title: module.label,
					href: resolve(home),
					icon: module.icon,
					after: (module as AppModule).nav?.after,
				},
			];
		}),
		m.common_nav_modules(),
	);

/** What can be made: the core's records and those of the modules in `enabled` (`create`). */
export const officeCreates = (enabled: readonly string[]) => [
	{ label: m.orders_new(), href: resolve("/(app)/orders/new") },
	{ label: m.customers_new(), href: resolve("/(app)/customers/new") },
	{ label: m.equipment_new(), href: resolve("/(app)/equipment/new") },
	{ label: m.engineers_new(), href: resolve("/(app)/engineers/new") },
	...modules.flatMap((module: AppModule) => {
		const page = modulePages[module.id].create;
		return page && module.create && enabled.includes(module.id)
			? [{ label: module.create.label(), href: resolve(page) }]
			: [];
	}),
];
