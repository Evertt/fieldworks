import type { getOrderFormOptions } from "../order.remote.ts";
import { chosenUnitIds } from "./chosen-units.ts";
import { engineerOptions } from "./engineer-options.ts";
import type { OrderPrefill } from "./prefill.ts";

/**
 * Who a new order is for, where and on which units, with what there is to choose from next: read from
 * what's `chosen` so far, or else from the record it was opened from (`prefill`). A customer's only
 * site is chosen for them, and the engineers who service the chosen units come first.
 */
export function orderAnswers(
	chosen: {
		customerId: string | null | undefined;
		siteId: string | null | undefined;
		unitIds: readonly string[] | undefined;
	},
	options: Pick<
		Awaited<ReturnType<typeof getOrderFormOptions>>,
		"customers" | "sites" | "equipments" | "engineers"
	>,
	prefill?: OrderPrefill,
) {
	const customerId = chosen.customerId ?? prefill?.customerId ?? "";
	const customer = options.customers.find((each) => String(each.id) === customerId);

	const sites = options.sites.filter((each) => String(each.customerId) === customerId);
	const onlySite = sites.length === 1 ? String(sites[0].id) : "";
	const siteId = (chosen.siteId ?? prefill?.siteId) || onlySite;
	const site = sites.find((each) => String(each.id) === siteId);

	// Those of the site, which is where the work is.
	const units = options.equipments.filter((unit) =>
		site ? unit.site.id === site.id : String(unit.customerId) === customerId,
	);
	const unitIds = chosenUnitIds(chosen.unitIds, prefill?.unitIds ?? []);
	const engineers = engineerOptions(
		options.engineers.filter((engineer) => engineer.active),
		unitIds.map((id) => units.find((unit) => unit.id === id)?.specialty ?? null),
	);

	return { customerId, customer, sites, siteId, site, units, unitIds, engineers };
}
