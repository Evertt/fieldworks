import type { Runner } from "#lib/server/db/index.ts";
import { collect, collectNow, emit, save } from "#lib/server/extensions.ts";
import { Refused } from "#lib/server/refused.ts";

/**
 * Where core asks the modules about orders, besides their prices (`priceOrders()` in
 * `./pricing.ts`): each of the orders' extension points (`#lib/orders/extensions.ts`) has its one
 * caller here, for the modules that are on (by default the current tenant's).
 */
import {
	committed,
	companyTravel,
	companyLeg,
	created,
	type OrderChange,
	type OrderInTransaction,
	type OrderFacts,
	type OrderHours,
	hoursChanged,
	type OrderMutation,
	type OrderTag,
	type OrderUnitsSaving,
	saved,
	saving,
	tag,
	units,
} from "../extensions.ts";

export const companyLegWriter = () => {
	const writers = collectNow(companyLeg, undefined);
	return writers.length === 1 ? writers[0] : undefined;
};

export const canStoreCompanyTravel = () => !!companyLegWriter();

export async function travelPolicy(runner: Runner) {
	return (await collect(companyTravel, runner)).some(Boolean) && canStoreCompanyTravel()
		? ("hours" as const)
		: ("order" as const);
}

/** The modules' badges for each order, in the same order as `orders`. */
export async function tagOrders(
	orders: OrderFacts[],
	now = Temporal.Now.instant(),
	enabled?: readonly string[],
): Promise<OrderTag[][]> {
	if (!orders.length) return [];
	const answers = await collect(tag, { orders, now }, enabled);
	return orders.map((order) => answers.flatMap((tags) => tags.get(order.id) ?? []));
}

/**
 * Lets the modules refresh what they show about an order that core has saved, once the
 * transaction it was saved in (if any) has committed.
 */
export function orderCommitted(change: OrderChange, enabled?: readonly string[]) {
	emit(committed, change, enabled);
}

/**
 * Refuses a change that isn't the order form's (a status, a deletion) with what a module said when
 * it refused its part, for the whole change: the fields it names aren't there. Rethrows anything
 * else.
 */
export function refusedWhole(thrown: unknown): never {
	if (thrown instanceof Refused) throw new Refused(thrown.message);
	throw thrown;
}

/**
 * Lets the modules save their part of an order that core is changing in `change.tx`, right after
 * core's own change to it (and before deleting it): e.g. the materials of the order form, and the
 * stock that follows the order's status. Every change to an order's status, its form and its
 * deletion goes through here. Throws a `Refused` with the problems of a module that can't, on the
 * order form's fields (a part's are under `modules.<its id>`), which rolls the transaction back; a
 * change without the form refuses them for the whole change (`refusedWhole()`). Once all of them
 * have saved, those that read the whole order get their turn (`orders.saved`).
 */
export async function saveOrderParts(change: OrderMutation, enabled?: readonly string[]) {
	Refused.check(await save(saving, change, enabled));
	Refused.check(await save(saved, change, enabled));
}

/**
 * Lets the modules save their part of an order's units (`orders.units`), which `setOrderUnits()`
 * is setting in `change.tx`: after the units it gets are in, before the ones it loses go. Throws
 * a `Refused` with the problems of a module that can't let go of a unit; a problem without a
 * path is about the order form's units.
 */
export async function saveUnitParts(change: OrderUnitsSaving, enabled?: readonly string[]) {
	const problems = await save(units, change, enabled);
	Refused.check(
		problems.map((problem) => ({ ...problem, path: problem.path ?? ["equipmentIds"] })),
	);
}

/** Hours can change after sign-off without reapplying status or stock policy. */
export async function orderHoursChanged(change: OrderHours) {
	Refused.check(await save(hoursChanged, change));
}

/** Tells the modules of an order `createOrders()` made in `change.tx` (`orders.created`). */
export async function orderCreated(change: OrderInTransaction, enabled?: readonly string[]) {
	Refused.check(await save(created, change, enabled));
}
