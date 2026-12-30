/** The shared save and edit-dialog rules in docs/agents/kit.md. */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../../..", "src");
const sources = globSync("{lib,modules,routes}/**/*.{ts,svelte}", {
	cwd: root,
	exclude: ["modules/*/tests/**", "lib/paraglide/**"],
}).map((file) => ({ file, source: readFileSync(join(root, file), "utf8") }));

test("the activity log is the only edit clock", () => {
	for (const { file, source } of sources) {
		if (file === "lib/server/activity/version.ts") continue;
		// editVersion reads the tenant. A top-level columns object would run at import.
		expect(source, file).not.toMatch(/^const \w+ = \{[^}]*\beditVersion\(/m);
		// Automations bind queued jobs to the rule that scheduled them.
		if (!/^modules\/automations\/server\/(schema|automations|engine)\.ts$/.test(file))
			expect(source, file).not.toMatch(
				/\brevision\s*:\s*(?:integer\(|\w+\.revision\s*\+)|\babsenceVersion\b/,
			);
		expect(source, file).not.toMatch(
			/\b(?:version|\w+Version)\s*(?:===?|!==?)\s*(?![=\s]|undefined\b|"import")\w+|(?:===?|!==?)\s*\w+\.version\b|max\(\$\{activity\.id\}\)/,
		);
	}
});

// Count each exception, including the verb, so a second copy in the same file fails.
const exceptions: Record<string, string[]> = {
	// Tenant singletons, natural keys and settings reset by deleting the row.
	"lib/company/server/index.ts": ["insert companyDetails"],
	"lib/orders/server/types.ts": ["insert orderTypeSetting"],
	"lib/server/modules/settings.ts": ["update settingsTable"],
	"lib/server/simulation.ts": ["update simulation"],
	// Views log only when shared. User accounts, invitations and credentials have their own lifecycle.
	"lib/components/data-table/views.remote.ts": [
		"insert savedView",
		"update savedView",
		"update savedView",
	],
	"lib/engineers/form/account.remote.ts": ["update engineer"],
	"lib/server/auth/integrations.ts": ["insert integrationToken"],
	"routes/(ops)/ops/organizations/organizations.server.ts": ["insert invitation"],
	// Core saves own hooks, relations, numbering or Undo. Imports and sheets resolve several records together.
	"lib/customers/customers.remote.ts": ["insert customer", "update customer"],
	"lib/customers/server/import.ts": ["insert customer", "insert customerSite"],
	"lib/customers/server/sheet.ts": ["update customer", "insert customer"],
	"lib/engineers/engineers.remote.ts": ["insert engineer", "update engineer", "update engineer"],
	"lib/equipment/equipment.remote.ts": ["insert equipment", "update equipment"],
	"lib/equipment/server/import.ts": ["insert equipment", "insert equipmentCategory"],
	"lib/equipment/server/operations.ts": ["update equipment"],
	"lib/equipment/server/sheet.ts": ["update equipment"],
	"lib/orders/server/creation.ts": ["insert order"],
	"lib/orders/server/field.ts": ["update order"],
	"lib/orders/server/order-changes.ts": ["update order", "update order"],
	// File upload and time totals. Installed mobile clients can omit the time version.
	"lib/orders/server/photos.ts": ["insert orderPhoto"],
	"lib/orders/server/time.ts": ["update orderTime", "insert orderTime"],
	// Generated numbers and child rows, bulk creation, pause and automatic due dates, stock opening balances.
	"modules/condition/server/components.ts": ["insert component", "update component"],
	"modules/maintenance/server/orders.ts": ["update maintenancePlan"],
	"modules/maintenance/server/plans.ts": ["update maintenancePlan", "insert maintenancePlan"],
	"modules/materials/material.remote.ts": ["insert material"],
	// State transitions, measurements and append-only events.
	"modules/automations/server/progress.ts": ["insert orderProgress"],
	"modules/condition/server/conditions.ts": ["update unitCondition"],
	"modules/energy/server/evaluate.ts": ["insert energyAlert"],
	"modules/parts-shop/server/orders.ts": ["update shopOrder"],
	"modules/transport/server/trips.ts": ["insert transportStop"],
	"modules/trips/server/write.ts": ["insert trip", "insert tripOffer"],
	// Published documents, numbering, copies, reversals and a draft's lines. Shop product creation logs initial field values.
	"modules/invoices/server/credit-notes.ts": ["insert creditNote", "update creditNote"],
	"modules/invoices/server/invoices.ts": ["insert invoice", "update invoiceLine", "update invoice"],
	"modules/parts-shop/server/products.ts": ["insert shopProduct"],
	"modules/quotations/server/offers.ts": ["update q", "update q", "insert q"],
	// Cross-tenant partnerships, wallet postings, classification and copying rules from a previous year.
	"modules/partner-programme/server/classification.ts": ["insert orderClassification"],
	"modules/partner-programme/server/rules.ts": ["insert programmeYear", "update programmeYear"],
	"modules/partner-programme/server/wallet.ts": ["insert walletEntry"],
	"modules/partners/server/companies.ts": ["insert partnership", "update partnership"],
	"modules/partners/server/records.ts": ["update partnerShare"],
	"modules/partners/server/shares.ts": ["insert partnerShare"],
};
test("use saveAndLog for an insert or update followed by a creation or update entry", () => {
	const found: Record<string, string[]> = {};
	for (const { file, source } of sources) {
		if (!source.includes("recordActivity(") || file === "lib/server/save.ts") continue;
		// Stop at another write, log call or top-level function boundary. Ignore documentation examples.
		for (const [, verb, table] of source
			.replace(/\/\*[\s\S]*?\*\//g, "")
			.matchAll(
				/\.(insert|update)\((\w+)\)(?:(?!\.(?:insert|update|delete)\(|^\}|recordActivity\()[\s\S])*?recordActivity\(\w+,\s*\{[^}]*?\baction:\s*(?:[^,{}]*?\?\s*)?"(created|updated)"/gm,
			)) {
			(found[file] ??= []).push(verb + " " + table);
		}
	}
	expect(found).toEqual(exceptions);
});

// Dialogs with an edit version, including shared create/edit forms. A sent quotation's
// decision is a one-time claim, checked separately below.
const dialogs: Record<string, string[]> = {
	"modules/purchasing/routes/(app)/[number]/+page.svelte": ["orderPurchase", "callOffPurchase"],
	"lib/components/data-table/rename-view-dialog.svelte": ["renameView"],
	"lib/components/documents-card.svelte": ["editForm"],
	"lib/customers/form/site-dialog.svelte": ["updateCustomerSite", "addCustomerSite"],
	"lib/equipment/categories/category-dialog.svelte": [
		"updateEquipmentCategory",
		"addEquipmentCategory",
	],
	"lib/equipment/locations/location-dialog.svelte": ["editLocation", "addLocation"],
	"lib/orders/detail/engineer-card.svelte": ["setOrderColleagues"],
	"lib/orders/detail/work-report.svelte": ["resendSigned"],
	"lib/orders/detail/worker-days.svelte": ["setOrderDays"],
	"lib/orders/supplier-costs/supplier-costs-card.svelte": ["saveSupplierCost"],
	"lib/orders/time/time-dialog.svelte": ["saveOrderTime"],
	"lib/orders/type-settings/order-type-dialog.svelte": ["saveOrderType"],
	"lib/orders/ui/order-photos.svelte": ["assignPhoto"],
	"modules/automations/settings/automation-dialog.svelte": ["editAutomation", "addAutomation"],
	"modules/automations/settings/status-dialog.svelte": ["editStatus", "addStatus"],
	"modules/checklists/form/point-dialog.svelte": ["savePoint", "createPoint"],
	"modules/checklists/form/template-dialog.svelte": ["saveTemplate", "addTemplate"],
	"modules/condition/detail/component-dialog.svelte": ["saveComponent"],
	"modules/docks/form/dock-dialog.svelte": ["saveCustomerDock"],
	"modules/energy/setup/consumer-dialog.svelte": ["saveEnergyConsumer"],
	"modules/energy/setup/door-dialog.svelte": ["saveEnergyDoor"],
	"modules/energy/setup/zone-dialog.svelte": ["saveEnergyZone"],
	"modules/maintenance/form/plan-dialog.svelte": ["updatePlan", "createPlan"],
	"modules/materials/loose/loose-part-dialog.svelte": ["save"],
	"modules/materials/settings/place-dialog.svelte": ["storePlace"],
	"modules/parts-shop/form/product-dialog.svelte": ["saveShopProduct"],
	"modules/purchasing/purchase-dialog.svelte": ["storePurchase"],
	"modules/purchasing/receive-dialog.svelte": ["receiveGoods"],
	"modules/purchasing/supplier-dialog.svelte": ["storeSupplier"],
	"modules/quotations/edit.svelte": ["saveQuotation"],
	"modules/quotations/send.svelte": ["sendQuotation"],
	"modules/schedule/form/schedule-dialog.svelte": ["scheduleOrder"],
	"modules/workforce/absence-editor.svelte": ["manageAbsence"],
	"modules/workforce/entry.svelte": ["manageTime", "registerTime", "deleteTime"],
	"modules/workforce/journey.svelte": ["confirmJourney", "deleteJourney"],
	"modules/workforce/settings.svelte": ["keepOption", "keepContract"],
	"routes/(app)/budgets/+page.svelte": ["saveBudget"],
	"routes/(app)/settings/depots/depot-dialog.svelte": ["setDepot"],
	"routes/(mobile)/(planner)/planner/plan-dialog.svelte": ["planFromPhone"],
};
/** Dialogs whose record is held in a file of its own, as the page uses it too. */
const heldIn: Record<string, string> = {
	"lib/orders/time/time-dialog.svelte": "lib/orders/time/time-entry.svelte.ts",
};
test("each edit dialog holds the version and uses a fresh form on every opening", () => {
	const found: Record<string, string[]> = {};
	for (const { file, source: own } of sources) {
		if (!file.endsWith(".svelte")) continue;
		const holder = sources.find((other) => other.file === heldIn[file]);
		const source = own + (holder?.source ?? "");
		if (
			source.includes("shown.version") ||
			(/hidden=\{\{[^}]*\bversion:/.test(source) && source.includes("<FormDialog"))
		) {
			// Template declarations wrap the constructor in $derived, sometimes across lines.
			const held = [
				...source.matchAll(/(?:\bconst\s+|^\t)(\w+)\s*=\s*(?:\$derived\(\s*)?new ShownRecord\(/gm),
			].map(([, name]) => name);
			expect(held.length, file).toBeGreaterThan(0);
			for (const name of held) expect(source, file).toContain(name + ".version");
			found[file] = [...source.matchAll(/(\w+)\??\.for\((?:this\.)?(\w+)\.key\)/g)]
				.filter(([, , name]) => held.includes(name))
				.map(([, name]) => name);
		}
		// Kit fills an omitted id with the instance key. Shared create/edit forms
		// with an optional id must submit a blank value on creation.
		if (
			/(?:storePlace|saveComponent|storeSupplier|storePurchase|saveSupplierCost|manageTime|manageAbsence|keepOption)\.for\(shown.key\)/.test(
				source,
			)
		) {
			expect(source, file).toMatch(/\bid: [^,]*\? String\([^)]+\) : ""/);
		}
		if (file.endsWith("/quotations/decision.svelte")) {
			expect(source).toContain("decideQuotation.for(shown.key)");
			expect(source).toContain("bind:open={shown.open}");
		}
	}
	expect(found).toEqual(dialogs);
});
