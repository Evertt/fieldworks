/**
 * The customer portal's scopes: what a customer's contact may see is their customer's records in
 * the tenant, and of those at sites only the sites they're limited to (if they are, see
 * `CustomerAccess`). Every query of a `forCustomers` remote function (and a module's
 * `moduleRemote(id, "customer")`) builds its `where` from these, with what `currentCustomer()`
 * answers, so another customer's record (or another tenant's) is a 404, also by a tampered id.
 *
 * An order is at a site through its units: one a site-limited contact sees has at least one unit
 * at one of their sites or, without units, an explicit work site they see, and of its units they see only those at their sites.
 */
import { and, eq, or, type SQL, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import type { Runner } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import {
	user,
	portalContact,
	customerSite,
	equipment,
	order,
	orderSite,
	orderUnit,
} from "#lib/server/db/schema.ts";

import { type CustomerAccess, inTenant, tenantJoin } from "./session.ts";

/** A tenant table of a customer's records: with the customer's id and the tenant's. */
interface CustomerTable {
	organizationId: SQLiteColumn;
	customerId: SQLiteColumn;
}

/** The contact's customer's records of `table` in the current tenant. */
export const ofCustomer = (access: CustomerAccess, table: CustomerTable): SQL =>
	and(inTenant(table), eq(table.customerId, access.customer.id))!;

/**
 * Of records at a site (a unit's `equipment.siteId`, a site's own `customerSite.id`, a location's
 * `siteId`), those at the sites the contact sees: all of them (no condition) or theirs.
 */
export const atSites = (access: CustomerAccess, siteId: SQLiteColumn): SQL | undefined =>
	access.siteIds === null ? undefined : inList(siteId, access.siteIds);

/** For a query on `equipment`: the contact's customer's units at the sites they see. */
export const customerEquipment = (access: CustomerAccess): SQL =>
	and(ofCustomer(access, equipment), atSites(access, equipment.siteId))!;

/** For a query on `customerSite`: the contact's customer's sites they see. */
export const customerSites = (access: CustomerAccess): SQL =>
	and(ofCustomer(access, customerSite), atSites(access, customerSite.id))!;

/** Whether the contact sees the site `siteId`, one of their customer's (checked apart). */
export const seesSite = (access: CustomerAccess, siteId: number) =>
	access.siteIds === null || access.siteIds.includes(siteId);

/**
 * For a query on `order`: the contact's customer's orders they see, those with a unit at one of
 * their sites or an explicit site in scope for a visit without units.
 */
export function customerOrders(access: CustomerAccess): SQL {
	const own = ofCustomer(access, order);
	if (access.siteIds === null) return own;
	const [, unitOfLink] = tenantJoin(equipment, orderUnit.equipmentId);
	return and(
		own,
		or(
			and(
				sql`not exists (select 1 from ${orderUnit} where ${and(eq(orderUnit.orderId, order.id), inTenant(orderUnit))})`,
				sql`exists (select 1 from ${orderSite} where ${and(eq(orderSite.orderId, order.id), inTenant(orderSite), inList(orderSite.siteId, access.siteIds))})`,
			),
			sql`exists (select 1 from ${orderUnit} inner join ${equipment} on ${unitOfLink} where ${and(
				eq(orderUnit.orderId, order.id),
				inTenant(orderUnit),
				inList(equipment.siteId, access.siteIds),
			)})`,
		),
	)!;
}

/** The address belongs to a signed-in account invited for every site of this customer. */
export async function fullPortalRecipient(runner: Runner, customerId: number, address: string) {
	const [linked] = await runner
		.select({ id: portalContact.id })
		.from(portalContact)
		.innerJoin(user, eq(user.id, portalContact.userId))
		.where(
			and(
				inTenant(portalContact),
				eq(portalContact.customerId, customerId),
				eq(portalContact.email, address),
				eq(portalContact.allSites, true),
				eq(sql`lower(${user.email})`, address),
			),
		);
	return !!linked;
}
