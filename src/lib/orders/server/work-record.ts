/**
 * An order's work record: what was done on its site. Its units in their order at their sites (with
 * their category and location), the notes engineers wrote, and the sign-off with the customer's and
 * the engineer's signatures. Who sees what of it is declared once, in `audiences`; a scope finds
 * the order and names its audience, and `readWorkRecord()` reads what that audience sees. What
 * isn't the work record stays with each caller: the order's own columns, its customer and request,
 * prices, tags, history and checklists.
 */
import { and, asc, eq, type SQL, sql } from "drizzle-orm";

import { siteColumns } from "#lib/customers/server/index.ts";
import { firstName } from "#lib/engineers/index.ts";
import {
	type SiteOf,
	siteColumnsOf,
	type UnitAudience,
	unitColumns,
	type UnitOf,
} from "#lib/equipment/server/index.ts";
import { doneOrderStatuses, isDoneOrder } from "#lib/models.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { type Viewer, viewerAs } from "#lib/server/access/viewer.ts";
import { workReportRevision } from "#lib/server/activity/version.ts";
import {
	atSites,
	type CustomerAccess,
	doneAtCustomerOf,
	inTenant,
	type OrderRef,
	orderNamed,
	sameTenant,
	sharedOrderPhoto,
	tenantJoin,
	wholeOrder,
} from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import {
	customer,
	customerSite,
	engineer,
	equipment,
	equipmentCategory,
	order,
	orderNote,
	orderPhoto,
	orderSignoff,
	orderSite,
	orderWork,
	user,
} from "#lib/server/db/schema.ts";

import { colleaguesOf } from "./colleagues.ts";
import { timeOf } from "./time.ts";
import { listedUnitsOf } from "./units.ts";

/** What an audience sees of the work record. */
interface Policy {
	/** Only the crew edits. Customers see the completed report for a whole order. */
	report: "edit" | "read" | "completed";
	/** The notes engineers wrote. */
	notes: boolean;
	/** The time registered on it. */
	time: boolean;
	/**
	 * Who works on it besides its engineer: with their phone number, by name, or not at all (the
	 * engineer portal reads who's there with them: `alongside()`).
	 */
	colleagues: "full" | "name" | "omit";
	/** The sign-off, with the signatures. */
	signoff: boolean;
	/** Who in the office took the sign-off (an office user, on the engineer's behalf). */
	collectedBy: boolean;
	/** The order's engineer: by their full name, their first name only, or not at all. */
	engineer: "full" | "first" | "omit";
	/**
	 * Its units and their sites as which audience sees them (`readUnits()`'s policy): the office's
	 * (with the sites' `onSite` columns and the warranty), the engineer's (`onSite`, no warranty) or
	 * the customer's (the sites' address only).
	 */
	units: UnitAudience;
}

/** What each audience sees of an order's work record: the only place it's declared. */
const audiences = {
	office: {
		report: "read",
		notes: true,
		time: true,
		colleagues: "full",
		signoff: true,
		collectedBy: true,
		engineer: "full",
		units: "office",
	},
	engineer: {
		report: "edit",
		notes: true,
		time: true,
		colleagues: "omit",
		signoff: true,
		collectedBy: false,
		engineer: "omit",
		units: "engineerAtOrder",
	},
	// Of a colleague's done order, for whoever works for its customer now: what was found and done,
	// not the time it took nor who signed, and of its sites what every engineer sees.
	colleague: {
		report: "read",
		notes: true,
		time: false,
		colleagues: "name",
		signoff: false,
		collectedBy: false,
		engineer: "full",
		units: "engineer",
	},
	customer: {
		report: "completed",
		notes: false,
		time: false,
		colleagues: "omit",
		signoff: true,
		collectedBy: false,
		engineer: "first",
		units: "customer",
	},
	// Handed to the customer: their view of its units.
	workOrder: {
		report: "read",
		notes: false,
		time: true,
		colleagues: "name",
		signoff: true,
		collectedBy: false,
		engineer: "full",
		units: "customer",
	},
} as const satisfies Record<string, Policy>;

export type Audience = keyof typeof audiences;

declare const scoped: unique symbol;

/** Which order, and who reads it: made only by the scopes below. */
export interface WorkScope<A extends Audience> {
	readonly [scoped]: A;
	readonly audience: A;
	/** Picks the order, on `order` (the tenant's and the audience's). */
	readonly where: SQL;
	/** Of its units, only those this holds for (on `equipment`), e.g. a contact's sites. */
	readonly unitsAt: SQL | undefined;
	/** Whether material covering the order as a whole can be shared. */
	readonly whole: SQL<boolean>;
}

const scope = <A extends Audience>(audience: A, where: SQL, access?: CustomerAccess) =>
	({
		audience,
		where: and(where, inTenant(order))!,
		unitsAt: access && atSites(access, equipment.siteId),
		whole: wholeOrder(access),
	}) as WorkScope<A>;

/** The orders `viewer` may read (the access registry's `order` rule); none if it has no rule. */
const ordersOf = (viewer: Viewer) => visibleOrNone("order", "read", viewer);

/** The office's order `number`. */
export const officeOrder = async (number: string) =>
	scope("office", and(eq(order.number, number), await ordersOf(await viewerAs("office")))!);

/** The office's orders `numbers`, read together (`readWorkRecords()`). */
export const officeOrders = async (numbers: readonly string[]) =>
	scope("office", and(inList(order.number, numbers), await ordersOf(await viewerAs("office")))!);

/** The signed-in engineer's order `ref`. */
export const engineerWork = async (ref: OrderRef) => {
	return scope("engineer", and(orderNamed(ref), await ordersOf(await viewerAs("engineer")))!);
};

/**
 * The done order `number` of the customer of the signed-in engineer's order `ref`, whoever did it
 * (`doneAtCustomerOf()`).
 */
export const colleagueWork = async (ref: OrderRef, number: string) =>
	scope("colleague", and(eq(order.number, number), await doneAtCustomerOf(ref))!);

/** The customer's order `number` the contact sees, with only the units at their sites. */
export const customerWork = async (access: CustomerAccess, number: string) =>
	scope(
		"customer",
		and(eq(order.number, number), await ordersOf({ audience: "customer", access }))!,
		access,
	);

/**
 * The order `ref` as it prints (its work order), as `viewer` may have it: the office's any of the
 * tenant's, an engineer's their own done orders, a customer's contact's their done orders only (a
 * work order is what the engineer signed off), with only the units at their sites. Anyone else's:
 * none.
 */
export async function printedWorkOrder(ref: OrderRef, viewer: Viewer) {
	const named = orderNamed(ref);
	if (viewer.audience === "customer") {
		return scope(
			"workOrder",
			and(named, await ordersOf(viewer), inList(order.status, doneOrderStatuses))!,
			viewer.access,
		);
	}
	if (viewer.audience === "engineer") {
		return scope(
			"workOrder",
			and(named, await ordersOf(viewer), inList(order.status, doneOrderStatuses))!,
		);
	}
	if (viewer.audience === "office") {
		return scope("workOrder", and(named, await ordersOf(viewer))!);
	}
	return scope("workOrder", sql`0`);
}

/**
 * The order `ref` as it prints, for whoever `printedWorkOrder()` lets have it: what heads it, and its
 * work record, in one transaction: who may have it holds for all of it. What the page to print and the
 * PDF are both made from.
 */
export async function readPrintedOrder(ref: OrderRef, viewer: Viewer, runner: Transaction) {
	const scope = await printedWorkOrder(ref, viewer);
	const [[job], record] = await Promise.all([
		runner
			.select({
				id: order.id,
				whole: scope.whole,
				number: order.number,
				type: order.type,
				status: order.status,
				description: order.description,
				scheduledFor: order.scheduledFor,
				scheduledUntil: order.scheduledUntil,
				completedAt: order.completedAt,
				customerReference: order.customerReference,
				customerRemarks: order.customerRemarks,
				laborHours: order.laborHours,
				customerId: order.customerId,
				customer: {
					name: customer.name,
					code: customer.code,
					contactName: customer.contactName,
				},
			})
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(scope.where),
		readWorkRecord(scope, runner),
	]);
	if (!job || !record) return undefined;
	// Upload metadata is all we know. Never imply that it is the capture time or
	// expose storage keys or account ids in a customer document.
	const photos = await runner
		.select({
			id: orderPhoto.id,
			addedAt: orderPhoto.createdAt,
			addedBy: user.name,
			caption: orderPhoto.caption,
		})
		.from(orderPhoto)
		.leftJoin(user, eq(user.id, orderPhoto.userId))
		.where(
			and(
				inTenant(orderPhoto),
				eq(orderPhoto.orderId, job.id),
				sharedOrderPhoto(),
				await visibleOrNone("order_photo", "read", viewer),
			),
		)
		.orderBy(asc(orderPhoto.position), asc(orderPhoto.id));
	if (!job.whole) {
		job.description = m.orders_other_sites();
		job.customerReference = null;
		job.customerRemarks = null;
		// Both print layouts use zero for an absent order-wide labour total.
		job.laborHours = 0;
	}
	return { job, record, photos };
}

/** The sites of these customers as `audience` sees them, for the orders without units. */
const customerSitesOf = (customerIds: number[], audience: UnitAudience, runner: Runner) =>
	runner
		.select({ customerId: customerSite.customerId, site: siteColumnsOf(audience) })
		.from(customerSite)
		.innerJoin(...tenantJoin(customer, customerSite.customerId))
		.where(and(inList(customerSite.customerId, customerIds), inTenant(customerSite)));

/**
 * Where the work is: the units' sites (one, usually), or for an order without units the
 * chosen site, falling back to the customer's only site.
 */
function sitesOf<S extends { id: number }>(
	units: { site: S }[],
	customerSites: S[],
	siteId: number | null,
	audience: Audience | "dispatch",
): S[] {
	if (units.length) {
		// Keep every unit site. A separate meeting site must never bypass a contact's site scope.
		const chosen =
			audience === "office" || audience === "engineer" || audience === "dispatch"
				? customerSites.filter((s) => s.id === siteId)
				: [];
		return [...new Map([...chosen, ...units.map((u) => u.site)].map((s) => [s.id, s])).values()];
	}
	if (siteId !== null) return customerSites.filter((site) => site.id === siteId);
	return customerSites.length === 1 ? [...customerSites] : [];
}

/** Dispatch gets only work addresses for orders the caller has already scoped. */
export async function workSitesOf(ids: readonly number[], tx?: Transaction) {
	const runner = tx ?? db;
	const address = { ...siteColumns.address, country: customerSite.country };
	const [jobs, units] = await Promise.all([
		runner
			.select({ id: order.id, customerId: order.customerId, siteId: orderSite.siteId })
			.from(order)
			.leftJoin(orderSite, and(eq(orderSite.orderId, order.id), sameTenant(orderSite, order)))
			.where(and(inTenant(order), inList(order.id, ids))),
		listedUnitsOf(ids, {
			tx,
			columns: {
				site: address,
				installedAt: equipment.installedAt,
				category: equipmentCategory.name,
			},
		}),
	]);
	const choices = await runner
		.select({ customerId: customerSite.customerId, site: address })
		.from(customerSite)
		.where(
			and(
				inTenant(customerSite),
				inList(
					customerSite.customerId,
					jobs.map((j) => j.customerId),
				),
			),
		);
	const byCustomer = grouped(choices.map((c) => [c.customerId, c.site] as const));
	return new Map(
		jobs.map((job) => {
			const own = units.get(job.id) ?? [];
			const sites = sitesOf(own, byCustomer.get(job.customerId) ?? [], job.siteId, "dispatch");
			return [
				job.id,
				{
					sites,
					units: own,
					meeting: sites[0],
					chosenSiteId: job.siteId,
					ambiguous: !sites.length && (byCustomer.get(job.customerId)?.length ?? 0) > 1,
				},
			] as const;
		}),
	);
}

/** The orders' notes, oldest first, with who wrote them. */
const notesOf = (orderIds: number[], runner: Runner) =>
	runner
		.select({
			orderId: orderNote.orderId,
			id: orderNote.id,
			text: orderNote.text,
			createdAt: orderNote.createdAt,
			author: user.name,
		})
		.from(orderNote)
		.leftJoin(user, eq(orderNote.userId, user.id))
		.where(and(inList(orderNote.orderId, orderIds), inTenant(orderNote)))
		.orderBy(asc(orderNote.createdAt), asc(orderNote.id));

/** The orders' sign-offs, with who in the office took each. */
const signoffsOf = (orderIds: number[], runner: Runner) =>
	runner
		.select({
			orderId: orderSignoff.orderId,
			signerName: orderSignoff.signerName,
			signature: orderSignoff.signature,
			unsignedReason: orderSignoff.unsignedReason,
			engineerName: orderSignoff.engineerName,
			engineerSignature: orderSignoff.engineerSignature,
			signedAt: orderSignoff.signedAt,
			collectedBy: user.name,
		})
		.from(orderSignoff)
		.leftJoin(user, eq(orderSignoff.userId, user.id))
		.where(and(inList(orderSignoff.orderId, orderIds), inTenant(orderSignoff)));

/** The values of `entries` by their key. */
function grouped<K, V>(entries: Iterable<readonly [K, V]>) {
	const map = new Map<K, V[]>();
	for (const [key, value] of entries) map.set(key, [...(map.get(key) ?? []), value]);
	return map;
}

/** `rows` by their order, without its id. */
const byOrder = <T extends { orderId: number }>(rows: T[]) =>
	grouped(rows.map(({ orderId, ...row }) => [orderId, row] as const));

type Note = Omit<Awaited<ReturnType<typeof notesOf>>[number], "orderId">;
type StoredSignoff = Omit<
	Awaited<ReturnType<typeof signoffsOf>>[number],
	"orderId" | "collectedBy"
>;
/** A sign-off the customer signed. */
type Signoff = StoredSignoff & { signerName: string; signature: string };
/** One without the customer's signature. */
type Unsigned = StoredSignoff & { signerName: null; signature: null };
/** With who in the office took it, for an audience that's told. */
type Collected<A extends Audience> = PolicyOf<A>["collectedBy"] extends true
	? { collectedBy: string | null }
	: {};

/** Time registered on an order, as `timeOf()` reads it. */
export type TimeEntry = Omit<Awaited<ReturnType<typeof timeOf>>[number], "orderId">;

type PolicyOf<A extends Audience> = (typeof audiences)[A];

/** Whose view of the units audience `A` has. */
type UnitsOf<A extends Audience> = PolicyOf<A>["units"];

/** The work record as audience `A` sees it: a key its table says no to isn't in the type. */
export type WorkRecord<A extends Audience> = {
	workPerformed: string | null;
	/** In their order, each at its site. */
	units: UnitOf<UnitsOf<A>>[];
	/** Where the work is: the units' sites or the chosen site, with a single-site fallback. */
	sites: SiteOf<UnitsOf<A>>[];
} & (A extends "office" | "engineer" ? { siteId: number | null } : {}) &
	(PolicyOf<A>["report"] extends "edit" ? { workRevision: number } : {}) &
	(PolicyOf<A>["signoff"] extends true
		? {
				/** The sign-off with the customer's signature, or null. */
				signoff: (Signoff & Collected<A>) | null;
				/**
				 * The sign-off the customer didn't sign, or null: apart, as installed apps show a `signoff` as a
				 * signed one.
				 */
				unsigned: (Unsigned & Collected<A>) | null;
			}
		: {}) &
	(PolicyOf<A>["notes"] extends true ? { notes: Note[] } : {}) &
	(PolicyOf<A>["colleagues"] extends "omit"
		? {}
		: {
				colleagues: ({ id: number; name: string } & (PolicyOf<A>["colleagues"] extends "full"
					? { phone: string }
					: {}))[];
			}) &
	(PolicyOf<A>["time"] extends true ? { time: TimeEntry[] } : {}) &
	(PolicyOf<A>["engineer"] extends "omit" ? {} : { engineer: string | null });

/** The work record the scope's audience sees, or `undefined` (the caller 404s, with its message). */
export async function readWorkRecord<A extends Audience>(
	scope: WorkScope<A>,
	runner: Runner = db,
): Promise<WorkRecord<A> | undefined> {
	const [record] = (await readWorkRecords(scope, runner)).values();
	return record;
}

/**
 * The work records of the orders the scope picks, by their number, in as many statements as one
 * order's: for a batch query (`getOrder`). An order the scope doesn't reach isn't in it.
 */
export async function readWorkRecords<A extends Audience>(
	scope: WorkScope<A>,
	runner: Runner = db,
): Promise<Map<string, WorkRecord<A>>> {
	const policy: Policy = audiences[scope.audience];
	const found = await runner
		.select({
			id: order.id,
			number: order.number,
			customerId: order.customerId,
			siteId: orderSite.siteId,
			whole: scope.whole,
			status: order.status,
			workPerformed: orderWork.text,
			workRevision:
				policy.report === "edit" ? workReportRevision(orderWork.orderId) : sql<number>`0`,
			engineer: engineer.name,
		})
		.from(order)
		.leftJoin(orderSite, and(eq(orderSite.orderId, order.id), sameTenant(orderSite, order)))
		.leftJoin(orderWork, and(eq(orderWork.orderId, order.id), sameTenant(orderWork, order)))
		.leftJoin(...tenantJoin(engineer, order.engineerId))
		.where(scope.where);
	if (!found.length) return new Map();
	const ids = found.map((one) => one.id);
	const [units, customerSites, notes, time, colleagues, signoffs] = await Promise.all([
		listedUnitsOf(ids, { columns: unitColumns(policy.units), where: scope.unitsAt, tx: runner }),
		customerSitesOf([...new Set(found.map((one) => one.customerId))], policy.units, runner).then(
			(rows) => grouped(rows.map((row) => [row.customerId, row.site] as const)),
		),
		policy.notes ? notesOf(ids, runner).then(byOrder) : undefined,
		policy.time ? timeOf(ids, runner).then(byOrder) : undefined,
		policy.colleagues === "omit" ? undefined : colleaguesOf(ids, runner).then(byOrder),
		policy.signoff ? signoffsOf(ids, runner).then(byOrder) : undefined,
	]);
	return new Map(
		found.map((one) => {
			const own = units.get(one.id) ?? [];
			const [signed = null] = signoffs?.get(one.id) ?? [];
			let signoff: Record<string, unknown> | null = signed;
			if (signed && !policy.collectedBy) {
				const { collectedBy: _, ...rest } = signed;
				signoff = !one.whole && rest.unsignedReason ? { ...rest, unsignedReason: null } : rest;
			}
			const sites = sitesOf(
				own,
				customerSites.get(one.customerId) ?? [],
				one.siteId,
				scope.audience,
			);
			const record: Record<string, unknown> = {
				units: own,
				sites,
				workPerformed:
					one.whole && (policy.report !== "completed" || isDoneOrder(one.status))
						? one.workPerformed || null
						: null,
			};
			if (policy.report === "edit") record.workRevision = one.workRevision ?? 0;
			if (signoffs) {
				record.signoff = signed?.signature ? signoff : null;
				record.unsigned = signed && !signed.signature ? signoff : null;
			}
			if (scope.audience === "office" || scope.audience === "engineer") record.siteId = one.siteId;
			if (notes) record.notes = notes.get(one.id) ?? [];
			if (colleagues) {
				const theirs = colleagues.get(one.id) ?? [];
				record.colleagues =
					policy.colleagues === "full" ? theirs : theirs.map(({ id, name }) => ({ id, name }));
			}
			if (time) record.time = one.whole ? (time.get(one.id) ?? []) : [];
			if (policy.engineer === "full") record.engineer = one.engineer;
			// Only who's coming, by their first name.
			if (policy.engineer === "first") record.engineer = one.engineer && firstName(one.engineer);
			return [one.number, record as WorkRecord<A>];
		}),
	);
}

/** Public part of a sign-off, for a snapshot taken in the completion transaction. */
export async function signedWork(tx: Transaction, orderId: number) {
	const [signed] = await signoffsOf([orderId], tx);
	if (!signed) return null;
	const { orderId: _, collectedBy: _collector, ...work } = signed;
	return work;
}
