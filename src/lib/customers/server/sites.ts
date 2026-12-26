/**
 * Changing the tenant's customer sites, each in a transaction that also logs it
 * (`recordActivity`). A site is logged against its customer too (`parent`), so it shows on the
 * customer's activity card. A customer always keeps one site: its equipment has to be somewhere.
 * The modules have a say in a site's removal (`removingSite`, `#lib/customers/extensions.ts`).
 */
import { and, count, eq } from "drizzle-orm";

import { customerSubject } from "#lib/activity/index.ts";
import { type LoggedSubjects } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { customer, customerSite, equipment, orderSite } from "#lib/server/db/schema.ts";
import { vote } from "#lib/server/extensions.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { saveAndLog } from "#lib/server/save.ts";

import { removingSite } from "../extensions.ts";
import type { SiteInput } from "../form/site-schema.ts";

/** A site's customer, as the activity log and the pages know it. */
interface Owner {
	id: number;
	code: string;
}

/** A site as the activity log knows it: the record, and its customer as its parent. */
const subjects = (site: { id: number; name: string }, owner: Owner): LoggedSubjects => ({
	subject: { type: "site", id: site.id, label: site.name },
	parent: customerSubject(owner),
});

/** The tenant's customer with `id`, or a 404. */
async function findCustomer(tx: Transaction, id: number): Promise<Owner> {
	return orNotFound(
		await tx
			.select({ id: customer.id, code: customer.code })
			.from(customer)
			.where(idInTenant(customer, id)),
		m.customers_not_found(),
	);
}

/** The tenant's site with `id`, with its customer, or a 404. */
async function findSite(tx: Transaction, id: number) {
	return orNotFound(
		await tx
			.select({ site: customerSite, owner: { id: customer.id, code: customer.code } })
			.from(customerSite)
			.innerJoin(...tenantJoin(customer, customerSite.customerId))
			.where(idInTenant(customerSite, id)),
		m.customers_site_not_found(),
	);
}

/**
 * Adds a site to the tenant's customer `customerId`, in `tx`; returns its id. Not logged: it's a
 * new customer's first site, part of their creation (which `createCustomer` logs), or an import.
 */
export async function addSite(tx: Transaction, customerId: number, input: SiteInput) {
	const { organizationId } = currentTenant();
	const [created] = await tx
		.insert(customerSite)
		.values({ ...input, organizationId, customerId })
		.returning({ id: customerSite.id });
	return created.id;
}

type SiteAddress = Pick<
	typeof customerSite.$inferSelect,
	"address" | "postalCode" | "city" | "country"
>;

/**
 * What a change of a site's address sets besides it: its place on the map was the old address's, so
 * it goes when the site moves.
 */
export const placeAfter = (
	site: SiteAddress & Pick<typeof customerSite.$inferSelect, "latitude">,
	next: SiteAddress,
) =>
	site.latitude !== null &&
	(["address", "postalCode", "city", "country"] as const).some((part) => site[part] !== next[part])
		? { latitude: null, longitude: null }
		: {};

/** Puts the tenant's site `id` on the map, or moves it there; logged with its customer. */
export function placeSite(
	id: number,
	place: { latitude: number; longitude: number },
	version: number,
) {
	return db.transaction(async (tx) => {
		const { site, owner } = await findSite(tx, id);
		await saveAndLog(tx, customerSite, {
			before: site,
			version,
			values: place,
			type: "site",
			label: site.name,
			parent: customerSubject(owner),
		});
	});
}

/** Adds a site to the tenant's customer `customerId`, and logs it; returns the customer's code. */
export function createSite(customerId: number, input: SiteInput) {
	return db.transaction(async (tx) => {
		const owner = await findCustomer(tx, customerId);
		await saveAndLog(tx, customerSite, {
			values: { ...input, customerId: owner.id },
			type: "site",
			version: undefined,
			label: input.name,
			parent: customerSubject(owner),
		});
		return owner.code;
	});
}

/** Changes the tenant's site `id`; returns its customer's code. */
export function updateSite(id: number, input: SiteInput, version?: number) {
	return db.transaction(async (tx) => {
		const { site, owner } = await findSite(tx, id);
		await saveAndLog(tx, customerSite, {
			before: site,
			version,
			values: { ...input, ...placeAfter(site, input) },
			type: "site",
			label: input.name,
			parent: customerSubject(owner),
		});
		return owner.code;
	});
}

/**
 * Deletes the tenant's site `id`; refuses one with equipment, a customer's last site, and one a
 * module refuses (`removingSite`: it has records there, which would go with it). Returns its
 * customer's code.
 */
export function removeSite(id: number) {
	return db.transaction(async (tx) => {
		const { site, owner } = await findSite(tx, id);
		const [units] = await tx
			.select({ n: count() })
			.from(equipment)
			.where(and(eq(equipment.siteId, id), inTenant(equipment)));
		const [sites] = await tx
			.select({ n: count() })
			.from(customerSite)
			.where(and(eq(customerSite.customerId, owner.id), inTenant(customerSite)));
		if (units.n) throw new Refused(m.customers_site_delete_refused({ count: units.n }));
		const [linked] = await tx
			.select({ id: orderSite.orderId })
			.from(orderSite)
			.where(and(eq(orderSite.siteId, id), inTenant(orderSite)))
			.limit(1);
		if (linked) throw new Refused(m.customers_site_order_blocked());
		if (sites.n <= 1) throw new Refused(m.customers_site_delete_last());
		const refusals = await vote(removingSite, { tx, site: { id, customerId: owner.id } });
		if (refusals.length) throw new Refused(...refusals);
		await deleteAndLog(customerSite, { tx, ...subjects(site, owner) });
		return owner.code;
	});
}
