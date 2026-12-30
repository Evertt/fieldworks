/**
 * The data model, for `<DataModel>`: the tables as `virtual:wiki-app` reads them from the schema's
 * newest snapshot, in parts small enough to draw, and where each table of a part goes. The parts are
 * written here; `data-model.spec.ts` checks that every table is in one, so a new table can't be
 * missing from the wiki.
 */
import app from "virtual:wiki-app";

import type { ModuleId } from "#lib/modules/ids.ts";
import { m } from "#lib/paraglide/messages.js";

import { arrowHead } from "../arrow.ts";

export const { tables } = app;

export interface Part {
	id: string;
	title: () => string;
	/** The modules whose tables are in it. */
	modules: readonly ModuleId[];
	tables: readonly string[];
}

/** The main records of all parts, to start with. */
export const core: Part = {
	id: "core",
	title: m.wiki_area_core,
	modules: [],
	tables: [
		"customer",
		"customer_site",
		"equipment_category",
		"equipment_location",
		"equipment",
		"engineer",
		"order",
		"order_site",
		"order_unit",
		"order_request",
		"order_time",
		"order_line",
		"material",
		"order_signoff",
		"quotation",
		"contract",
		"invoice",
		"invoice_line",
		"user",
		"member",
	],
};

/** Every table, each in one part. */
export const parts: readonly Part[] = [
	{
		id: "orders",
		title: m.wiki_area_orders,
		modules: ["schedule"],
		tables: [
			"order",
			"order_request",
			"order_unit",
			"order_site",
			"order_colleague",
			"order_worker_days",
			"order_time",
			"order_time_return",
			"manual_distance",
			"order_creation",
			"time_receipt",
			"order_note",
			"order_work",
			"work_draft_pilot_usage",
			"work_draft_pilot_event",
			"order_message",
			"order_photo",
			"order_photo_unit",
			"order_document",
			"order_signoff",
			"order_purchase",
			"order_type_setting",
			"schedule_stop",
		],
	},
	{
		id: "customers",
		title: m.wiki_area_customers,
		modules: [],
		tables: [
			"customer",
			"customer_manager",
			"customer_site",
			"portal_contact",
			"portal_contact_site",
			"annual_budget",
			"equipment",
			"equipment_category",
			"equipment_location",
			"equipment_document",
			"location_document",
		],
	},
	{
		id: "people",
		title: m.wiki_area_people,
		modules: [],
		tables: [
			"organization",
			"organization_module",
			"company_details",
			"depot",
			"user",
			"account",
			"session",
			"verification",
			"member",
			"invitation",
			"engineer",
			"integration_token",
		],
	},
	{
		id: "log",
		title: m.wiki_area_log,
		modules: [],
		tables: [
			"activity",
			"notification_seen",
			"push_subscription",
			"undo_step",
			"deletion",
			"deletion_row",
			"import_record",
			"simulation",
			"bug_report",
			"saved_view",
			"table_memory",
		],
	},
	{
		id: "automations",
		title: m.wiki_area_automations,
		modules: ["automations", "charges"],
		tables: [
			"automation",
			"automation_customer",
			"automation_run",
			"progress_status",
			"order_progress",
			"charge_settings",
		],
	},
	{
		id: "inspection",
		title: m.wiki_area_inspection,
		modules: ["checklists", "condition"],
		tables: [
			"checklist",
			"checklist_result",
			"checklist_photo",
			"checklist_template",
			"checklist_template_category",
			"checklist_template_item",
			"component",
			"component_checkpoint",
			"condition_defect",
			"condition_defect_photo",
			"condition_point_defect",
			"condition_settings",
			"unit_condition",
		],
	},
	{
		id: "contracts",
		title: m.wiki_area_contracts,
		modules: ["contracts", "maintenance"],
		tables: ["contract", "contract_equipment", "maintenance_plan", "maintenance_settings"],
	},
	{
		id: "invoices",
		title: m.wiki_area_invoices,
		modules: ["invoices", "quotations"],
		tables: [
			"quotation",
			"invoice",
			"invoice_line",
			"invoicing_settings",
			"credit_note",
			"credit_note_line",
		],
	},
	{
		id: "materials",
		title: m.wiki_area_materials,
		modules: ["materials", "purchasing"],
		tables: [
			"material",
			"order_line",
			"order_line_location",
			"loose_part",
			"stock_location",
			"stock_movement",
			"stock_movement_location",
			"supplier",
			"material_supplier",
			"purchase_order",
			"purchase_line",
		],
	},
	{
		id: "partners",
		title: m.wiki_area_partners,
		modules: ["partners"],
		tables: ["partnership", "partner_share", "partner_customer", "partner_site"],
	},
	{
		id: "programme",
		title: m.wiki_area_programme,
		modules: ["partner-programme", "parts-shop"],
		tables: [
			"partner_account",
			"partner_programme_year",
			"partner_order_classification",
			"partner_bonus_year",
			"partner_bonus_credit_note",
			"partner_wallet_entry",
			"shop_category",
			"shop_product",
			"shop_product_checkpoint",
			"shop_order",
			"shop_order_line",
		],
	},
	{
		id: "trips",
		title: m.wiki_area_trips,
		modules: ["trips", "workforce", "map"],
		tables: [
			"engineer_position",
			"trip",
			"trip_stop",
			"trip_offer",
			"trip_depot",
			"workforce_option",
			"workforce_contract",
			"workforce_time",
			"workforce_journey",
			"workforce_absence",
		],
	},
	{
		id: "docks",
		title: m.wiki_area_docks,
		modules: ["docks", "energy"],
		tables: [
			"dock_position",
			"dock_state",
			"dock_session",
			"dock_event",
			"dock_escalation",
			"energy_site",
			"energy_zone",
			"energy_consumer",
			"energy_door",
			"energy_door_event",
			"energy_reading",
			"energy_threshold",
			"energy_alert",
		],
	},
	{
		id: "transport",
		title: m.wiki_area_transport,
		modules: ["transport"],
		tables: [
			"transport_location",
			"transport_vehicle",
			"transport_driver",
			"transport_trip",
			"transport_stop",
			"transport_pallet",
			"transport_scan",
		],
	},
];

/** The part a table is in. */
export const partOf = (table: string) => parts.find((part) => part.tables.includes(table));

/** The part with a module's tables. */
export const partOfModule = (id: ModuleId) => parts.find((part) => part.modules.includes(id))!;

/** The sizes of the drawing, in pixels. */
const size = { width: 250, head: 32, row: 20, foot: 6, gapX: 72, gapY: 20, margin: 12 } as const;

/** A column of a drawn table, and the table it refers to. */
interface Row {
	name: string;
	key: boolean;
	to?: string;
}

interface TableBox {
	name: string;
	x: number;
	y: number;
	width: number;
	height: number;
	/** From another part: drawn by its name alone. */
	outside: boolean;
	rows: Row[];
}

export interface Drawing {
	width: number;
	height: number;
	boxes: TableBox[];
	/** From a table's row to the table it refers to. */
	lines: { from: string; to: string; path: string; head: string }[];
}

/** A table's columns, each with what it refers to; `main` keeps the keys and the most telling few. */
function rowsOf(name: string, main: boolean): Row[] {
	const table = tables[name];
	const target = new Map<string, string>();
	for (const { to, columns } of table.references) {
		// The last column of a reference is the record's own id; the ones before it repeat its owner.
		const own = columns.at(-1)!;
		target.set(target.has(own) ? columns[0] : own, to);
	}
	const telling = /^(status|number|name|type)$/;
	const columns = table.columns.filter((column) => !column.endsWith("_organization_id"));
	const isKey = (column: string) => table.primaryKey.includes(column);
	const few = columns
		.filter((column) => !isKey(column) && !target.has(column) && !/_id$|_at$/.test(column))
		.sort((a, b) => Number(telling.test(b)) - Number(telling.test(a)))
		.slice(0, 3);
	return columns
		.filter((column) => !main || isKey(column) || target.has(column) || few.includes(column))
		.map((column) => ({ name: column, key: isKey(column), to: target.get(column) }));
}

/**
 * Where the tables of `part` go: a table right of the ones it refers to, so the lines run left, in
 * columns about as high as a screen. Tables of other parts that it refers to stand at the left.
 */
export function drawingOf(part: Part): Drawing {
	const main = part === core;
	const own = new Set(part.tables);
	const outside = new Set(
		main
			? []
			: part.tables.flatMap((name) =>
					tables[name].references.map(({ to }) => to).filter((to) => !own.has(to)),
				),
	);
	const names = [...part.tables, ...outside];

	const ranks = new Map<string, number>();
	const rankOf = (name: string, seen: string[] = []): number => {
		const known = ranks.get(name);
		if (known !== undefined) return known;
		if (outside.has(name) || seen.includes(name)) return 0;
		const targets = tables[name].references
			.map(({ to }) => to)
			.filter((to) => to !== name && (own.has(to) || outside.has(to)));
		const rank = targets.length
			? 1 + Math.max(...targets.map((to) => rankOf(to, [...seen, name])))
			: 0;
		ranks.set(name, rank);
		return rank;
	};

	const boxes = new Map<string, TableBox>(
		names.map((name) => {
			const rows = outside.has(name) ? [] : rowsOf(name, main);
			const height = size.head + (rows.length ? rows.length * size.row + size.foot : 0);
			return [
				name,
				{ name, x: 0, y: 0, width: size.width, height, outside: outside.has(name), rows },
			];
		}),
	);
	const all = [...boxes.values()];
	const total = all.reduce((sum, box) => sum + box.height + size.gapY, 0);
	const tallest = Math.max(560, Math.min(1000, total / 3), ...all.map((box) => box.height));

	let x: number = size.margin;
	let height = 0;
	for (const rank of [...new Set(names.map((name) => rankOf(name)))].sort((a, b) => a - b)) {
		let y: number = size.margin;
		const column = all
			.filter((box) => rankOf(box.name) === rank)
			.sort((a, b) => Number(b.outside) - Number(a.outside) || b.height - a.height);
		for (const box of column) {
			if (y > size.margin && y + box.height > tallest + size.margin) {
				x += size.width + size.gapX;
				y = size.margin;
			}
			box.x = x;
			box.y = y;
			y += box.height + size.gapY;
			height = Math.max(height, y);
		}
		x += size.width + size.gapX;
	}

	const lines = all.flatMap((box) =>
		box.rows.flatMap((row, index) => {
			const target = row.to && row.to !== box.name ? boxes.get(row.to) : undefined;
			if (!target) return [];
			const start = { x: box.x, y: box.y + size.head + (index + 0.5) * size.row };
			const sameColumn = target.x === box.x;
			const end = {
				x: sameColumn ? target.x : target.x + target.width,
				y: target.y + size.head / 2,
			};
			const bend = sameColumn ? end.x - 40 : end.x + 44;
			return [
				{
					from: box.name,
					to: target.name,
					path: `M ${start.x} ${start.y} C ${start.x - 44} ${start.y}, ${bend} ${end.y}, ${end.x} ${end.y}`,
					head: arrowHead({ x: bend, y: end.y }, end),
				},
			];
		}),
	);
	return { width: x - size.gapX + size.margin, height, boxes: all, lines };
}

/** The table someone means by `text`: that name, or the shortest that holds it. */
export function findTable(text: string): string | undefined {
	const wanted = text.trim().toLowerCase().replace(/\s+/g, "_");
	if (!wanted) return undefined;
	if (wanted in tables) return wanted;
	return Object.keys(tables)
		.sort((a, b) => a.length - b.length)
		.find((name) => name.includes(wanted));
}
