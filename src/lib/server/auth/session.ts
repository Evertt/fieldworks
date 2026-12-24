import { getRequestEvent } from "$app/server";
import { error } from "@sveltejs/kit";
import { and, asc, eq, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import { isCustomerContact, isFieldEngineer, managerRoles, parseRoles } from "#lib/auth/index.ts";
import { effectiveModules } from "#lib/modules/graph.ts";
import type { ModuleId } from "#lib/modules/ids.ts";
import type { OrderTypeSettings } from "#lib/orders/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import {
	engineer,
	member,
	organization,
	organizationModule,
	orderTypeSetting,
	portalContact,
	portalContactSite,
} from "#lib/server/db/schema.ts";
import { perRequest } from "#lib/server/per-request.ts";

import { currentRun } from "./runs.ts";

/** The organization a request works in, with the signed-in user's role there. */
export interface Tenant {
	organizationId: string;
	name: string;
	slug: string;
	/** The member's roles, see `memberRoles` in `#lib/auth/roles.ts` (a member may have several). */
	roles: string[];
	modules: string[];
	/**
	 * What the organization changed about the order types (its own names, the hidden ones), as
	 * stored: `label("orderType", …)` reads the names from here on the server (see
	 * `#lib/orders/types.ts`). None: all as standard.
	 */
	orderTypes?: OrderTypeSettings;
}

/**
 * The tenant for a signed-in user: their active organization, or the first they joined if that's
 * not set (or they're no longer a member of it). Loaded once per request in `hooks.server.ts`.
 */
export async function loadTenant(
	userId: string,
	activeOrganizationId: string | null | undefined,
): Promise<Tenant | undefined> {
	const memberships = await db
		.select({ organizationId: member.organizationId, role: member.role })
		.from(member)
		.where(eq(member.userId, userId))
		.orderBy(asc(member.createdAt));
	const current =
		memberships.find((row) => row.organizationId === activeOrganizationId) ?? memberships[0];
	if (!current) return undefined;
	return tenantOf(current.organizationId, { roles: parseRoles(current.role) });
}

/**
 * The modules an organization has on. A row for a module that's no longer there (removed from the
 * app) does nothing, and neither does one whose requirements are off; the always-on modules need no
 * row.
 */
export async function enabledModules(runner: Runner, organizationId: string) {
	const rows = await runner
		.select({ id: organizationModule.moduleId })
		.from(organizationModule)
		.where(eq(organizationModule.organizationId, organizationId));
	return effectiveModules(rows.map((row) => row.id));
}

/**
 * The organization as a tenant, with `roles`: a member's (`loadTenant()`), or none for the system
 * (`asSystem()`: the daily jobs, the simulations, an integration's request). Its modules that are
 * on, and its order types' settings, so the system's work names them as its members see them.
 * Undefined for an organization that isn't there.
 */
export async function tenantOf(
	organizationId: string,
	{ roles }: { roles: string[] },
	runner: Runner = db,
): Promise<Tenant | undefined> {
	const [[found], modules, typeSettings] = await Promise.all([
		runner
			.select({ name: organization.name, slug: organization.slug })
			.from(organization)
			.where(eq(organization.id, organizationId)),
		enabledModules(runner, organizationId),
		runner
			.select({
				type: orderTypeSetting.type,
				names: orderTypeSetting.names,
				hidden: orderTypeSetting.hidden,
				selfPlan: orderTypeSetting.selfPlan,
			})
			.from(orderTypeSetting)
			.where(eq(orderTypeSetting.organizationId, organizationId)),
	]);
	if (!found) return undefined;
	return {
		organizationId,
		...found,
		roles,
		modules,
		orderTypes: Object.fromEntries(
			typeSettings.map(({ type, names, hidden, selfPlan }) => [
				type,
				{ names, hidden, ...(selfPlan && { selfPlan }) },
			]),
		),
	};
}

/**
 * The signed-in user, or a 401. The gate of `forUsers` in `#lib/server/remote-functions.ts`: the redirect to
 * /login in `hooks.server.ts` only guards page requests, not remote function calls.
 */
export function requireUser() {
	// Work in another tenant, as the system or a developer (`./runs.ts`).
	const run = currentRun();
	if (run) return run.user;
	const { user } = getRequestEvent().locals;
	if (!user) error(401, m.common_error_not_signed_in());
	return user;
}

/** The tenant the code works in, as loaded: the run's (`./runs.ts`), else the request's, if any. */
export const loadedTenant = () => currentRun()?.tenant ?? getRequestEvent().locals.tenant;

/**
 * The signed-in user and their current tenant, whatever their role there, or a 401/403. For code
 * that both the office and the engineer portal use (`inTenant`, the stock ledger); remote functions
 * are gated by `forMembers` or `forEngineers` (`#lib/server/remote-functions.ts`) instead.
 */
export function requireTenant() {
	const user = requireUser();
	const tenant = loadedTenant();
	if (!tenant) error(403, m.common_error_no_organization());
	return { user, ...tenant };
}

/**
 * The signed-in user and their current tenant, or a 401/403. Refuses field engineers (see
 * `isFieldEngineer`), who only use the engineer portal, and customer contacts
 * (`isCustomerContact`), who only use the customer portal.
 */
export function requireMember() {
	const tenant = requireTenant();
	if (isFieldEngineer(tenant.roles)) error(403, m.common_error_engineers_use_portal());
	if (isCustomerContact(tenant.roles)) error(403, m.common_error_customers_use_portal());
	return tenant;
}

/**
 * The signed-in user, their current tenant and the engineer record linked to their account there
 * (`engineer.userId`), or a 401/403. The gate of `forEngineers` in `#lib/server/remote-functions.ts`, the
 * engineer portal's remote functions, which scope their queries to `engineer.id` as well as the
 * tenant. Looked up once per request.
 */
export const requireEngineer = perRequest(async () => {
	const tenant = requireTenant();
	const linked = await linkedEngineer();
	if (!linked) error(403, m.common_error_not_linked());
	return { ...tenant, engineer: linked };
});

/** The current tenant's engineer record linked to the signed-in user, if there is one. */
const linkedEngineer = () =>
	db.query.engineer.findFirst({
		where: and(eq(engineer.userId, requireTenant().user.id), inTenant(engineer)),
	});

/** Whether `requireEngineer()` would let the signed-in user in, an office member too. */
export const isLinkedEngineer = async () => !!(await linkedEngineer());

/** What a customer contact may see: their customer, and its sites they're limited to, if any. */
export interface CustomerAccess {
	/** Their `portal_contact`. */
	contactId: number;
	customer: { id: number; code: string; name: string };
	/** The ids of the customer's sites they see, or `null` for all of them (also those to come). */
	siteIds: number[] | null;
}

/**
 * The signed-in user, their current tenant and the customer their account is a contact of there
 * (`portal_contact`), with the sites they may see, or a 401/403. The gate of `forCustomers` in
 * `#lib/server/remote-functions.ts`, the customer portal's remote functions, which scope their
 * queries to the customer (and its sites, see `#lib/server/auth/customer.ts`) as well as the
 * tenant. Looked up once per request.
 */
export const requireCustomer = perRequest(async () => {
	const tenant = requireTenant();
	// A customer contact only: an office member or engineer isn't one, even if linked.
	if (!isCustomerContact(tenant.roles)) error(403, m.common_error_not_customer());
	const access = await customerAccessIn(tenant.organizationId, tenant.user.id);
	if (!access) error(403, m.common_error_not_customer());
	return { ...tenant, ...access };
});

/**
 * What the user may see as a customer's contact in organization `organizationId` (not necessarily
 * the current tenant: a scanned QR code's, see `viewerIn()`), or nothing if they aren't a contact
 * there. The one lookup of a contact: `requireCustomer()` and `viewerIn()` share it.
 */
export async function customerAccessIn(
	organizationId: string,
	userId: string,
): Promise<CustomerAccess | undefined> {
	const linked = await db.query.portalContact.findFirst({
		columns: { id: true, allSites: true },
		where: and(eq(portalContact.userId, userId), eq(portalContact.organizationId, organizationId)),
		with: { customer: { columns: { id: true, code: true, name: true } } },
	});
	if (!linked) return undefined;
	const siteIds = linked.allSites
		? null
		: (
				await db
					.select({ id: portalContactSite.siteId })
					.from(portalContactSite)
					.where(
						and(
							eq(portalContactSite.contactId, linked.id),
							eq(portalContactSite.organizationId, organizationId),
						),
					)
			).map((row) => row.id);
	return { contactId: linked.id, customer: linked.customer, siteIds };
}

/**
 * Scopes a query to the current tenant: `.where(and(inTenant(customer), …))`. Every query on a
 * tenant table needs it, also when looking up a record by id (ids are global).
 */
export function inTenant(table: { organizationId: SQLiteColumn }): SQL {
	return eq(table.organizationId, requireTenant().organizationId);
}

/** A table of tenant records: with an `id` and the `organizationId` that `inTenant()` compares. */
export interface TenantTable {
	id: SQLiteColumn;
	organizationId: SQLiteColumn;
}

/**
 * `table.id = id` in the current tenant: the way to look a record up by an id from the client
 * (ids are global). An `eq(table.id, id)` without `inTenant()` stands out in review.
 */
export const idInTenant = (table: TenantTable, id: number | string): SQL =>
	and(eq(table.id, id), inTenant(table))!;

/** `table.id in ids` in the current tenant: the way to load the records of ids from the client. */
export const idsInTenant = (table: TenantTable, ids: number[]): SQL =>
	and(inList(table.id, ids), inTenant(table))!;

/**
 * The arguments of a join on `table` through `foreignKey`, kept in the tenant (ids are global):
 * `.leftJoin(...tenantJoin(engineer, order.engineerId))`.
 */
export const tenantJoin = <T extends TenantTable>(table: T, foreignKey: SQLiteColumn) =>
	[table, and(eq(foreignKey, table.id), inTenant(table))!] as const;

/**
 * `a` and `b` are of the same tenant: for a join or a correlated subquery whose outer row holds the
 * tenant (`organization_id`), e.g. a unit's latest condition. Instead of spelling out
 * `eq(a.organizationId, b.organizationId)`.
 */
export const sameTenant = (
	a: { organizationId: SQLiteColumn },
	b: { organizationId: SQLiteColumn },
) => eq(a.organizationId, b.organizationId);

/**
 * The current tenant, if it has `moduleId`; otherwise a 404, as if the module's pages and data
 * didn't exist. The gate of a module's remote functions (`moduleRemote()` in
 * `#lib/server/remote-functions.ts`) and endpoints. Office members only, unless `anyRole` (the
 * engineer portal's, whose own gate follows).
 */
export function requireModule(moduleId: ModuleId, { anyRole = false } = {}) {
	const tenant = anyRole ? requireTenant() : requireMember();
	if (!tenant.modules.includes(moduleId)) error(404, m.common_error_not_found());
	return tenant;
}

/** The current tenant, if the user has one of `roles` in it; otherwise a 403. */
export function requireRole(...roles: string[]) {
	const tenant = requireMember();
	if (!tenant.roles.some((role) => roles.includes(role))) {
		error(403, m.common_error_no_permission());
	}
	return tenant;
}

/** The current tenant, if the user is an owner or an admin (`managerRoles`) in it; otherwise a 403. */
export const requireManager = () => requireRole(...managerRoles);

// --- Inside a gated remote function ----------------------------------------------------------
//
// A remote function's gate (`#lib/server/remote-functions.ts`) has admitted the request before its handler
// runs; these read what the gate checked, without checking a role again. They still refuse (a
// 401/403) when there's no user or tenant, so calling one where no gate ran is never unsafe.

/** The signed-in user, in a remote function gated by `forUsers` (or any stricter gate). */
export const currentUser = () => requireUser();

/**
 * The signed-in user and their tenant (`organizationId`, `roles`, `modules`, …), in a remote
 * function gated by `forMembers`, `forManagers`, `forEngineers`, `forAnyRole` or a module's set.
 */
export const currentTenant = () => requireTenant();

/**
 * The engineer record of the signed-in user, in a remote function gated by `forEngineers`: without
 * its id (and its account, the way back to it). The engineer's orders are `engineerOrders()`'s
 * (`./engineer.ts`), which reads the id itself, so no one else compares it by hand.
 */
export const currentEngineer = async (): Promise<Omit<LinkedEngineer, "id" | "userId">> => {
	const { id: _id, userId: _userId, ...handed } = (await requireEngineer()).engineer;
	return handed;
};

/** The engineer record linked to the signed-in user, as `requireEngineer()` finds it. */
type LinkedEngineer = Awaited<ReturnType<typeof requireEngineer>>["engineer"];

/**
 * The customer the signed-in contact sees, and its sites they're limited to (`siteIds`, `null` for
 * all), in a remote function gated by `forCustomers`.
 */
export const currentCustomer = async (): Promise<CustomerAccess> => {
	const { contactId, customer, siteIds } = await requireCustomer();
	return { contactId, customer, siteIds };
};

/** Queue partition only. Every write still needs a fresh authenticated engineer request. */
export function noteOwner() {
	const { organizationId, user } = currentTenant();
	return JSON.stringify([organizationId, user.id]);
}
