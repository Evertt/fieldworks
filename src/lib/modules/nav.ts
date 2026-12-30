/**
 * Where the modules' entries go in the sidebar (`src/routes/(app)/app-sidebar.svelte`). A module's
 * manifest may say `nav: { after: "<id>" }`, naming a core entry (`coreNavIds`) or another module;
 * without it, its entry is in the sidebar's Modules group. Pure and isomorphic.
 */
import type { Component } from "svelte";

/** The ids of the sidebar's core entries, which a module's `nav.after` may name. */
const coreNavIds = [
	"dashboard",
	"orders",
	"assistant",
	"activity",
	"customers",
	"equipment",
	"engineers",
] as const;

export type CoreNavId = (typeof coreNavIds)[number];

/**
 * An entry in a shell's sidebar (`src/lib/shells/nav-sidebar.svelte`): in the office's a core section's
 * (`id` one of `coreNavIds`) or a module's (its id). It's the current page's on its `href` and the
 * pages under it, or with `exact` only on its own (a home page's), and on those of `also`.
 */
export interface NavItem {
	id: string;
	title: string;
	href: string;
	icon: Component;
	/** Current on its own page only, not on those under it: a home page's entry. */
	exact?: boolean;
	/** Other paths it's current on, and the pages under them, e.g. Equipment on a location's. */
	also?: string[];
}

/** Whether `item` is the entry of the page at `pathname` (see `NavItem`). */
export function isCurrentAt(pathname: string, item: NavItem): boolean {
	if (item.exact) return pathname === item.href;
	return [item.href, ...(item.also ?? [])].some(
		(path) => pathname === path || pathname.startsWith(`${path}/`),
	);
}

/** A group of entries in the sidebar, under a label if it has one. */
export interface NavGroup {
	label?: string;
	items: NavItem[];
}

/**
 * The sidebar's groups with the tenant's modules (`modules`, in registry order) placed in them:
 * each module with `after` right after that entry, behind the modules already placed after it or
 * after those (so several after one entry keep registry order, and a chain stays together); a module may go after another module, whichever
 * comes first in registry order. The rest, without `after` or after an entry that isn't shown (a
 * module that's off), go in a last group labelled `modulesLabel`. Empty groups are left out, and
 * `groups` is left as it was.
 */
export function placeNav(
	groups: NavGroup[],
	modules: (NavItem & { after?: string })[],
	modulesLabel: string,
): NavGroup[] {
	const entry = ({ id, title, href, icon }: NavItem): NavItem => ({ id, title, href, icon });
	const placed = groups.map((group) => ({ ...group, items: [...group.items] }));
	/** The entry each module placed so far went after. */
	const placedAfter = new Map<string, string>();
	/** Whether `id` was placed after `anchor`, or after a module that was, and so on. */
	const follows = (id: string, anchor: string) => {
		for (let at = placedAfter.get(id); at !== undefined; at = placedAfter.get(at)) {
			if (at === anchor) return true;
		}
		return false;
	};
	let waiting = modules.filter((module) => module.after !== undefined);
	for (let progress = true; progress;) {
		progress = false;
		for (const module of waiting) {
			const after = module.after!;
			const group = placed.find((g) => g.items.some((item) => item.id === after));
			if (!group) continue;
			// Behind the anchor and everything already placed after it, directly or through others.
			let index = group.items.findIndex((item) => item.id === after);
			while (index + 1 < group.items.length && follows(group.items[index + 1].id, after)) index++;
			group.items.splice(index + 1, 0, entry(module));
			placedAfter.set(module.id, after);
			waiting = waiting.filter((other) => other !== module);
			progress = true;
		}
	}
	const rest = modules
		.filter((module) => module.after === undefined || waiting.includes(module))
		.map(entry);
	return [...placed, { label: modulesLabel, items: rest }].filter((group) => group.items.length);
}
