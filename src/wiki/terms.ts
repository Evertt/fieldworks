/**
 * The words the wiki explains where you meet them: a click on one (`<Term id="gate" />`) opens a
 * short explanation, with links to the wiki pages, the code and the tables behind it. The diagrams'
 * boxes are terms too. A text may name other terms, `[[gate]]` with its words after a bar
 * (`[[gate|the gate]]`), which open in the same place (`term-parts.ts`); a blank line starts a
 * paragraph.
 *
 * Every module is a term under its own id, described by its manifest. `terms.spec.ts` checks that
 * the pages, files, tables and terms named here exist, in both languages.
 */
import { label } from "#lib/i18n/index.ts";
import { type ModuleId, moduleIds } from "#lib/modules/ids.ts";
import { modules } from "#lib/modules/manifests.ts";
import { m } from "#lib/paraglide/messages.js";

import { moduleNotes } from "./module-notes.ts";

export interface TermInfo {
	/** Its name: a message function, read where it's shown. */
	title: () => string;
	text: () => string;
	/** The wiki pages that say more, by slug. */
	pages?: readonly string[];
	/** The file or folder it lives in, from the project root. */
	source?: string;
	/** The tables that hold it. */
	tables?: readonly string[];
}

const ownTerms = {
	customer: {
		title: m.wiki_term_customer,
		text: m.wiki_term_customer_text,
		pages: ["start/roles-and-shells"],
		source: "src/lib/auth/roles.ts",
		tables: ["portal_contact", "portal_contact_site"],
	},
	engineer: {
		title: m.wiki_term_engineer,
		text: m.wiki_term_engineer_text,
		pages: ["domains/engineers"],
		source: "src/lib/server/auth/engineer.ts",
		tables: ["engineer", "order_colleague", "order_worker_days"],
	},
	planner: {
		title: m.wiki_term_planner,
		text: m.wiki_term_planner_text,
		pages: ["start/roles-and-shells"],
		source: "src/lib/auth/roles.ts",
		tables: ["member"],
	},
	owner: {
		title: m.wiki_term_owner,
		text: m.wiki_term_owner_text,
		pages: ["start/roles-and-shells"],
		source: "src/lib/auth/roles.ts",
		tables: ["member", "invitation"],
	},
	developer: {
		title: m.wiki_term_developer,
		text: m.wiki_term_developer_text,
		source: "src/lib/server/bug-reports/developers.ts",
	},
	app: {
		title: m.wiki_term_app,
		text: m.wiki_term_app_text,
		pages: ["across/offline"],
		source: "docs/agents/mobile.md",
	},
	browser: {
		title: m.wiki_term_browser,
		text: m.wiki_term_browser_text,
		pages: ["across/offline"],
		source: "src/service-worker/index.ts",
	},
	server: {
		title: m.wiki_term_server,
		text: m.wiki_term_server_text,
		pages: ["start/what-fieldworks-is", "internals/architecture"],
		source: "src/lib/server/remote-functions.ts",
	},
	domains: {
		title: m.wiki_term_domains,
		text: m.wiki_term_domains_text,
		pages: ["internals/architecture"],
		source: "docs/agents/structure.md",
	},
	module: {
		title: m.wiki_term_module,
		text: m.wiki_term_module_text,
		pages: ["modules/overview"],
		source: "docs/agents/modules.md",
		tables: ["organization_module"],
	},
	db: {
		title: m.wiki_term_db,
		text: m.wiki_term_db_text,
		pages: ["internals/data-model"],
		source: "docs/agents/database.md",
	},
	tx: {
		title: m.wiki_term_tx,
		text: m.wiki_term_tx_text,
		source: "src/lib/server/db/serialize.ts",
	},
	salvo: {
		title: m.wiki_term_salvo,
		text: m.wiki_term_salvo_text,
		pages: ["modules/docks"],
		source: "src/modules/docks/routes/(api)/ingest/+server.ts",
		tables: ["dock_event", "dock_state"],
	},
	feed: {
		title: m.wiki_term_feed,
		text: m.wiki_term_feed_text,
		pages: ["modules/energy"],
		source: "src/modules/energy/docs/ingest.md",
		tables: ["energy_reading", "energy_door_event"],
	},
	token: {
		title: m.wiki_term_token,
		text: m.wiki_term_token_text,
		source: "src/lib/server/auth/integrations.ts",
		tables: ["integration_token"],
	},
	clock: {
		title: m.wiki_term_clock,
		text: m.wiki_term_clock_text,
		pages: ["internals/cloudflare"],
		source: "src/lib/server/jobs/daily.ts",
		tables: ["simulation"],
	},
	jobs: {
		title: m.wiki_term_jobs,
		text: m.wiki_term_jobs_text,
		source: "src/lib/server/jobs/daily.ts",
	},
	mail: {
		title: m.wiki_term_mail,
		text: m.wiki_term_mail_text,
		source: "src/lib/server/mail/send.ts",
	},
	files: {
		title: m.wiki_term_files,
		text: m.wiki_term_files_text,
		pages: ["orders/photos"],
		source: "src/lib/server/files/stored.ts",
		tables: ["order_photo", "order_document", "equipment_document"],
	},
	claude: {
		title: m.wiki_term_claude,
		text: m.wiki_term_claude_text,
		source: "src/lib/orders/server/triage.ts",
	},
	cloudflare: {
		title: m.wiki_term_cloudflare,
		text: m.wiki_term_cloudflare_text,
		pages: ["internals/cloudflare"],
		source: "cloudflare/entry.ts",
	},
	node: { title: m.wiki_term_node, text: m.wiki_term_node_text, source: "README.md" },
	office: {
		title: m.wiki_term_office,
		text: m.wiki_term_office_text,
		pages: ["start/roles-and-shells"],
		source: "src/lib/auth/shells.ts",
	},
	plannerpages: {
		title: m.wiki_term_plannerpages,
		text: m.wiki_term_plannerpages_text,
		pages: ["start/roles-and-shells"],
		source: "src/routes/(mobile)/(planner)/planner/planner.remote.ts",
	},
	engportal: {
		title: m.wiki_term_engportal,
		text: m.wiki_term_engportal_text,
		pages: ["start/roles-and-shells"],
		source: "src/lib/orders/server/field.ts",
	},
	custportal: {
		title: m.wiki_term_custportal,
		text: m.wiki_term_custportal_text,
		pages: ["start/roles-and-shells"],
		source: "src/lib/server/auth/customer.ts",
	},
	devpages: {
		title: m.wiki_term_devpages,
		text: m.wiki_term_devpages_text,
		pages: ["across/bug-reporter"],
		source: "src/lib/server/bug-reports/developers.ts",
	},
	wiki: {
		title: m.wiki_term_wiki,
		text: m.wiki_term_wiki_text,
		pages: ["start/what-fieldworks-is"],
		source: "src/wiki/pages/start/what-fieldworks-is.md",
	},
	gate: {
		title: m.wiki_term_gate,
		text: m.wiki_term_gate_text,
		pages: ["internals/gates", "internals/one-change"],
		source: "src/lib/server/remote-functions.ts",
	},
	handler: {
		title: m.wiki_term_handler,
		text: m.wiki_term_handler_text,
		source: "src/lib/server/refused.ts",
	},
	tenancy: {
		title: m.wiki_term_tenancy,
		text: m.wiki_term_tenancy_text,
		pages: ["internals/tenancy"],
		source: "docs/agents/tenancy.md",
		tables: ["organization", "member"],
	},
	access: {
		title: m.wiki_term_access,
		text: m.wiki_term_access_text,
		pages: ["internals/permissions"],
		source: "src/lib/server/access/core.ts",
	},
	log: {
		title: m.wiki_term_log,
		text: m.wiki_term_log_text,
		pages: ["across/activity-log"],
		source: "src/lib/server/activity/log.ts",
		tables: ["activity"],
	},
	live: {
		title: m.wiki_term_live,
		text: m.wiki_term_live_text,
		pages: ["across/live-updates", "internals/one-change"],
		source: "src/lib/server/changes.ts",
	},
	bell: {
		title: m.wiki_term_bell,
		text: m.wiki_term_bell_text,
		pages: ["across/notifications"],
		source: "src/lib/server/notifications/rules.ts",
		tables: ["notification_seen"],
	},
	undo: {
		title: m.wiki_term_undo,
		text: m.wiki_term_undo_text,
		pages: ["across/undo"],
		source: "src/lib/server/undo/undo.ts",
		tables: ["undo_step", "deletion", "deletion_row"],
	},
	lists: {
		title: m.wiki_term_lists,
		text: m.wiki_term_lists_text,
		pages: ["across/lists"],
		source: "docs/agents/lists.md",
		tables: ["saved_view", "table_memory"],
	},
	recorder: {
		title: m.wiki_term_recorder,
		text: m.wiki_term_recorder_text,
		pages: ["across/bug-reporter"],
		source: "src/lib/bug-reports/recorder.svelte.ts",
		tables: ["bug_report"],
	},
	orders: {
		title: m.wiki_term_orders,
		text: m.wiki_term_orders_text,
		pages: ["orders/lifecycle"],
		source: "src/lib/orders/lifecycle.ts",
	},
	customers: {
		title: m.wiki_term_customers,
		text: m.wiki_term_customers_text,
		pages: ["domains/customers"],
		source: "src/lib/customers/server/index.ts",
	},
	equipment: {
		title: m.wiki_term_equipment,
		text: m.wiki_term_equipment_text,
		pages: ["domains/equipment"],
		source: "src/lib/equipment/server/index.ts",
	},
	engineers: {
		title: m.wiki_term_engineers,
		text: m.wiki_term_engineers_text,
		pages: ["domains/engineers"],
		source: "src/lib/engineers",
		tables: ["engineer"],
	},
	unit: {
		title: m.wiki_term_unit,
		text: m.wiki_term_unit_text,
		pages: ["domains/equipment"],
		tables: ["equipment", "equipment_location", "equipment_category"],
	},
	site: {
		title: m.wiki_term_site,
		text: m.wiki_term_site_text,
		pages: ["domains/customers"],
		tables: ["customer_site"],
	},
	qr: {
		title: m.wiki_term_qr,
		text: m.wiki_term_qr_text,
		pages: ["domains/equipment"],
		source: "src/routes/q",
	},
	timeline: {
		title: m.wiki_term_timeline,
		text: m.wiki_term_timeline_text,
		pages: ["domains/unit-timeline"],
		source: "src/lib/equipment/server/timeline.ts",
	},
	ext: {
		title: m.wiki_term_ext,
		text: m.wiki_term_ext_text,
		pages: ["internals/extension-points"],
		source: "docs/agents/modules.md",
	},
	savehook: {
		title: m.wiki_term_savehook,
		text: m.wiki_term_savehook_text,
		source: "src/lib/orders/extensions.ts",
	},
	pricing: {
		title: m.wiki_term_pricing,
		text: m.wiki_term_pricing_text,
		source: "src/lib/orders/server/pricing.ts",
	},
	billable: {
		title: m.wiki_term_billable,
		text: m.wiki_term_billable_text,
		pages: ["modules/invoices"],
		source: "src/modules/invoices/server/billable.ts",
	},
	triage: {
		title: m.wiki_term_triage,
		text: m.wiki_term_triage_text,
		pages: ["orders/awaiting-acceptance"],
		source: "src/lib/orders/server/triage.ts",
		tables: ["order_request"],
	},
	workcheck: {
		title: m.wiki_term_workcheck,
		text: m.wiki_term_workcheck_text,
		source: "src/lib/orders/server/work-check.ts",
	},
	time: {
		title: m.wiki_term_time,
		text: m.wiki_term_time_text,
		source: "src/lib/orders/server/time.ts",
		tables: ["order_time"],
	},
	signoff: {
		title: m.wiki_term_signoff,
		text: m.wiki_term_signoff_text,
		pages: ["orders/work-record"],
		source: "src/lib/orders/server/work-record.ts",
		tables: ["order_signoff"],
	},
	workrecord: {
		title: m.wiki_term_workrecord,
		text: m.wiki_term_workrecord_text,
		pages: ["orders/work-record"],
		source: "src/lib/orders/server/work-record.ts",
	},
	workorder: {
		title: m.wiki_term_workorder,
		text: m.wiki_term_workorder_text,
		pages: ["orders/service-report"],
		source: "src/modules/checklists/server",
	},
	nen: {
		title: m.wiki_term_nen,
		text: m.wiki_term_nen_text,
		pages: ["modules/condition"],
		source: "src/modules/condition/nen2767.ts",
		tables: ["unit_condition", "condition_defect"],
	},
	credit: {
		title: m.wiki_term_credit,
		text: m.wiki_term_credit_text,
		pages: ["modules/partner-programme"],
		source: "src/modules/partner-programme/model.ts",
		tables: ["partner_wallet_entry"],
	},
	ledger: {
		title: m.wiki_term_ledger,
		text: m.wiki_term_ledger_text,
		pages: ["modules/materials"],
		source: "src/modules/materials/server/stock.ts",
		tables: ["stock_movement", "stock_location"],
	},
	st_wait: {
		title: () => label("orderStatus", "awaiting_acceptance"),
		text: m.wiki_term_st_wait_text,
		pages: ["orders/awaiting-acceptance"],
		source: "src/lib/orders/server/acceptance.ts",
		tables: ["order_request"],
	},
	st_quote: {
		title: () => label("orderStatus", "quote"),
		text: m.wiki_term_st_quote_text,
		pages: ["orders/lifecycle"],
		source: "src/lib/orders/lifecycle.ts",
	},
	st_planned: {
		title: () => label("orderStatus", "scheduled"),
		text: m.wiki_term_st_planned_text,
		pages: ["orders/lifecycle"],
		source: "src/lib/orders/lifecycle.ts",
	},
	st_way: {
		title: () => label("orderStatus", "on_the_way"),
		text: m.wiki_term_st_way_text,
		pages: ["orders/lifecycle"],
		source: "src/lib/orders/lifecycle.ts",
	},
	st_busy: {
		title: () => label("orderStatus", "in_progress"),
		text: m.wiki_term_st_busy_text,
		pages: ["orders/lifecycle"],
		source: "src/lib/orders/lifecycle.ts",
	},
	st_done: {
		title: () => label("orderStatus", "completed"),
		text: m.wiki_term_st_done_text,
		pages: ["orders/lifecycle"],
		source: "src/lib/orders/lifecycle.ts",
	},
	st_billed: {
		title: () => label("orderStatus", "invoiced"),
		text: m.wiki_term_st_billed_text,
		pages: ["orders/lifecycle"],
		source: "src/lib/orders/lifecycle.ts",
		tables: ["invoice", "invoice_line"],
	},
	st_off: {
		title: () => label("orderStatus", "cancelled"),
		text: m.wiki_term_st_off_text,
		pages: ["orders/lifecycle"],
		source: "src/lib/orders/lifecycle.ts",
	},
	ownstatus: {
		title: m.wiki_term_ownstatus,
		text: m.wiki_term_ownstatus_text,
		pages: ["modules/automations"],
		source: "src/modules/automations/server/engine.ts",
		tables: ["progress_status", "order_progress"],
	},
} satisfies Record<string, TermInfo>;

export type TermId = keyof typeof ownTerms | ModuleId;

/** A module as a term: its name and description, how it works, and its page. */
function moduleTerm(id: ModuleId): TermInfo {
	const manifest = () => modules.find((module) => module.id === id)!;
	return {
		title: () => manifest().label,
		text: () => `${manifest().description}\n\n${moduleNotes[id]()}`,
		pages: [`modules/${id}`],
	};
}

const moduleTerms = Object.fromEntries(moduleIds.map((id) => [id, moduleTerm(id)])) as Record<
	ModuleId,
	TermInfo
>;

export const terms: Record<TermId, TermInfo> = { ...ownTerms, ...moduleTerms };
