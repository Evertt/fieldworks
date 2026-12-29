/**
 * The modules and the ones they build on, for `<ModuleLinks>`: where each is drawn, the arrows
 * between them (from the manifests, `moduleEdges()`), and the names of the places and hooks a module
 * adds to, which `virtual:wiki-app` reads from its folder.
 */
import type { ModuleId } from "#lib/modules/ids.ts";
import { m } from "#lib/paraglide/messages.js";

import { arrowHead, type Point } from "../arrow.ts";
import { moduleEdges } from "../module-map/module-map.ts";

export type ModuleEdge = ReturnType<typeof moduleEdges>[number];

/** The drawing, in pixels: as wide as the wiki's column, and scrolled sideways on a phone. */
export const linksDrawing = { width: 668, height: 420, nodeWidth: 148, nodeHeight: 40 } as const;

const columns = [0, 173, 346, 520];

/** Where each module is drawn: its column and its top. The last column's need no module to its left. */
const places: Record<ModuleId, [column: number, top: number]> = {
	partners: [0, 10],
	condition: [0, 105],
	checklists: [0, 200],
	invoices: [0, 295],
	schedule: [0, 375],
	materials: [1, 60],
	maintenance: [1, 150],
	"partner-programme": [1, 295],
	trips: [1, 375],
	quotations: [2, 10],
	purchasing: [2, 70],
	contracts: [2, 150],
	"parts-shop": [2, 245],
	map: [2, 335],
	automations: [3, 10],
	charges: [3, 70],
	workforce: [3, 130],
	docks: [3, 205],
	energy: [3, 295],
	transport: [3, 375],
};

/** The top left of a module's box. */
export function placeOf(id: ModuleId): Point {
	const [column, top] = places[id];
	return { x: columns[column], y: top };
}

/** The line of `edge` and its arrowhead: down or up a column, or across from side to side. */
export function linkShape({ from, to }: Pick<ModuleEdge, "from" | "to">) {
	const { nodeWidth, nodeHeight } = linksDrawing;
	const [a, b] = [placeOf(from), placeOf(to)];
	if (a.x === b.x) {
		const down = b.y > a.y;
		const x = a.x + nodeWidth / 2;
		const start = { x, y: down ? a.y + nodeHeight : a.y };
		const end = { x, y: down ? b.y : b.y + nodeHeight };
		return { path: `M ${x} ${start.y} V ${end.y}`, head: arrowHead(start, end) };
	}
	const left = b.x < a.x;
	const start = { x: left ? a.x : a.x + nodeWidth, y: a.y + nodeHeight / 2 };
	const end = { x: left ? b.x + nodeWidth : b.x, y: b.y + nodeHeight / 2 };
	const middle = (start.x + end.x) / 2;
	return {
		path: `M ${start.x} ${start.y} C ${middle} ${start.y}, ${middle} ${end.y}, ${end.x} ${end.y}`,
		head: arrowHead({ x: middle, y: end.y }, end),
	};
}

/** What a module needs, uses when it's on, and what uses it. */
export function linksOf(id: ModuleId, edges: readonly ModuleEdge[] = moduleEdges()) {
	return {
		needs: edges.filter((edge) => edge.from === id && edge.kind === "requires").map((e) => e.to),
		uses: edges.filter((edge) => edge.from === id && edge.kind === "enhances").map((e) => e.to),
		usedBy: edges.filter((edge) => edge.to === id).map((edge) => edge.from),
	};
}

/** The names of the places on pages that modules add to: slots and form parts, by their folder. */
export const placeNames: Record<string, () => string> = {
	"checklists.client.rejected": m.wiki_place_checklist,
	"checklists.field.checklist": m.wiki_place_checklist,
	"checklists.field.rejected": m.wiki_place_checklist,
	"checklists.order.rejected": m.wiki_place_checklist,
	"client.home": m.wiki_place_client_home,
	"portal.home": m.wiki_place_portal_home,
	"client.order": m.wiki_place_client_order,
	"client.unit": m.wiki_place_client_unit,
	"client.unit.badges": m.wiki_place_client_unit,
	"client.unit.facts": m.wiki_place_client_unit,
	"contracts.detail.side": m.wiki_place_contract,
	"customers.detail.add": m.wiki_place_customer,
	"customers.detail.main": m.wiki_place_customer,
	"customers.detail.side": m.wiki_place_customer,
	"dashboard.cards": m.wiki_place_dashboard,
	"dashboard.stats": m.wiki_place_dashboard,
	"energy.door": m.wiki_place_energy_door,
	"equipment.detail.add": m.wiki_place_unit,
	"equipment.detail.side": m.wiki_place_unit,
	"orders.detail.add": m.wiki_place_order,
	"orders.detail.main": m.wiki_place_order,
	"orders.detail.side": m.wiki_place_order,
	"orders.next": m.wiki_place_order,
	"orders.form": m.wiki_place_order_form,
	"partner-programme.client.wallet": m.wiki_place_wallet,
	"portal.order": m.wiki_place_job,
};

/**
 * The names of the core's hooks. Not those between two modules, which the arrows show, nor the ones
 * that only pass a detail along (a tag in a list, a figure).
 */
export const hookNames: Record<string, () => string> = {
	accessRules: m.wiki_hook_access,
	saving: m.wiki_hook_saving,
	created: m.wiki_hook_created,
	committed: m.wiki_hook_committed,
	daily: m.wiki_hook_daily,
	notificationRules: m.wiki_hook_bell,
	timeline: m.wiki_hook_timeline,
	siteSummary: m.wiki_hook_site,
	costs: m.wiki_hook_costs,
	workOrderParts: m.wiki_hook_work_order,
	adjustPrices: m.wiki_hook_prices,
	billableItems: m.wiki_hook_billable,
	spreadsheets: m.wiki_hook_imports,
	searchSources: m.wiki_hook_search,
	restoring: m.wiki_hook_undo,
	visitSequence: m.wiki_hook_visits,
	routeEndpoints: m.wiki_hook_route_endpoints,
	sweeps: m.wiki_hook_sweeps,
	absences: m.wiki_hook_absences,
	simulationRun: m.wiki_hook_simulation,
};

/** The names of `keys`, each once: two slots of one page are one place. */
export const namesOf = (keys: readonly string[], names: Record<string, () => string>) => [
	...new Set(keys.flatMap((key) => names[key]?.() ?? [])),
];
