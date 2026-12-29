import { createContext } from "svelte";
import { SvelteSet } from "svelte/reactivity";

import type { FormDraft } from "#lib/components/form/form-snapshot.ts";

import type { getOrderFormOptions } from "../order.remote.ts";

type Options = Awaited<ReturnType<typeof getOrderFormOptions>>;

export interface OrderDraft {
	key: string;
	owner: string;
	step: number;
	customerId: string;
	siteId: string;
	unitIds: number[];
	form: FormDraft;
}

/** Recheck the references as a group. Never silently drop a site or unit on resume. */
export function available(draft: OrderDraft, options: Options) {
	if (draft.owner !== options.draftOwner) return false;
	const customer = options.customers.find(({ id }) => String(id) === draft.customerId);
	if (!customer) return false;
	if (
		draft.siteId &&
		!options.sites.some(
			(site) => site.customerId === customer.id && String(site.id) === draft.siteId,
		)
	)
		return false;
	return draft.unitIds.every((id) =>
		options.equipments.some(
			(unit) =>
				unit.id === id &&
				unit.customerId === customer.id &&
				(!draft.siteId || String(unit.site.id) === draft.siteId),
		),
	);
}

/** Per planner shell, in memory only. Never share across tabs, roles, accounts or tenants. */
function orderDrafts() {
	const drafts = new Map<string, OrderDraft>();
	const closed = new SvelteSet<string>();
	return {
		// During an unsuccessful navigation the new page's history state may
		// never become current. The enclosing planner owns this acknowledgement.
		created: undefined as string | undefined,
		list: (owner: string) => [...drafts.values()].filter((item) => item.owner === owner).reverse(),
		open: (key: string) => !closed.has(key),
		keep(draft: OrderDraft) {
			if (closed.has(draft.key)) return;
			drafts.delete(draft.key);
			drafts.set(draft.key, draft);
		},
		close(key: string) {
			closed.add(key);
			drafts.delete(key);
		},
	};
}

const [current, provide] = createContext<ReturnType<typeof orderDrafts>>();
export const provideOrderDrafts = () => provide(orderDrafts());
export const currentOrderDrafts = current;
