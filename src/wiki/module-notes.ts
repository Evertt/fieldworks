/** How each module works, in a few sentences: under its description in the diagrams (`terms.ts`). */
import type { ModuleId } from "#lib/modules/ids.ts";
import { m } from "#lib/paraglide/messages.js";

export const moduleNotes: Record<ModuleId, () => string> = {
	partners: m.wiki_module_partners,
	invoices: m.wiki_module_invoices,
	schedule: m.wiki_module_schedule,
	checklists: m.wiki_module_checklists,
	condition: m.wiki_module_condition,
	materials: m.wiki_module_materials,
	"partner-programme": m.wiki_module_partner_programme,
	map: m.wiki_module_map,
	trips: m.wiki_module_trips,
	maintenance: m.wiki_module_maintenance,
	contracts: m.wiki_module_contracts,
	quotations: m.wiki_module_quotations,
	purchasing: m.wiki_module_purchasing,
	"parts-shop": m.wiki_module_parts_shop,
	automations: m.wiki_module_automations,
	charges: m.wiki_module_charges,
	workforce: m.wiki_module_workforce,
	docks: m.wiki_module_docks,
	energy: m.wiki_module_energy,
	transport: m.wiki_module_transport,
};
