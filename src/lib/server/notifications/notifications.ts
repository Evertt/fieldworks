/**
 * Notifications, worked out from the activity log: an entry is one for the signed-in user when a
 * rule of their audience matches it (the core's, `./rules.ts`, and those of the tenant's modules,
 * `notificationRules`), it's in the window (the last 30 days), and someone else made it (or the
 * system). Nothing is stored per user but how far they've read (`notification_seen`): the entries
 * after it are unread. A rule added later covers past entries too.
 *
 * The office's bell (`forMembers`), the engineer portal's (`forEngineers`, whose rules read the
 * engineer's orders through `engineerActivity()`) and the customer portal's (`forCustomers`, whose
 * rules read the contact's orders through `customerActivity()`) share these.
 */
import { and, desc, eq, gt, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import {
	type CustomerActivity,
	type NotificationAudience,
	type NotificationCategory,
	type NotificationRule,
	notificationRules,
} from "#lib/notifications/extensions.ts";
import { readableTypes, visibleOrNone } from "#lib/server/access/index.ts";
import { viewerAs } from "#lib/server/access/viewer.ts";
import { type ActivityEntry, present, stillStands } from "#lib/server/activity/index.ts";
import {
	currentCustomer,
	currentTenant,
	engineerActivity,
	idInTenant,
	inTenant,
} from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList, literal } from "#lib/server/db/parameters.ts";
import { activity, notificationSeen, order, orderCorrection } from "#lib/server/db/schema.ts";
import { collectNow } from "#lib/server/extensions.ts";
import { orNotFound } from "#lib/server/records.ts";

import { coreNotificationRules, subjectNumber } from "./rules.ts";

/** How far back the bell looks. */
const NOTIFICATION_DAYS = 30;
/** The most entries the tray shows: the newest. */
const TRAY_SIZE = 50;
/** The most unread entries the dot counts: one more reads as "9+". */
const UNREAD_CAP = 9;

/** A notification: an activity entry as the feed shows it, with its category and whether it's new. */
export interface NotificationEntry extends ActivityEntry {
	category: NotificationCategory;
	/** Newer than what the user had seen when the tray was read. */
	unread: boolean;
}

/** What a bell shows of one: not its note, which is for who reads the log. */
export type BellEntry = Omit<NotificationEntry, "note" | "undone">;

/** What the dot says (see `Notifications.unread()`). */
export interface UnreadNotifications {
	/** How many came in after what the user has seen, up to one more than `UNREAD_CAP`. */
	count: number;
	/** The newest one's id, or `null` without any. */
	newest: number | null;
}

/** The rules of `audience`: the core's, then the `modules`' (those that are on), in registry order. */
export function rulesFor(
	audience: NotificationAudience,
	modules: readonly string[],
): NotificationRule[] {
	const contributed = collectNow(notificationRules, undefined, modules).flat();
	return [...coreNotificationRules, ...contributed].filter((rule) => rule.audience === audience);
}

/** The signed-in user's notifications, for reading now and after later changes. */
export interface Notifications {
	/** What the dot says: the unread ones, counted up to a cap, and the newest one. */
	unread(): Promise<UnreadNotifications>;
	/** How far the user has read: an activity entry's id, or 0. */
	lastSeen(): Promise<number>;
	/** The newest notifications' ids and categories (at most `limit`), after entry `after`. */
	matching(
		limit: number,
		after?: number,
	): Promise<{ id: number; category: NotificationCategory }[]>;
}

/** The orders the signed-in engineer reads: the access registry's `order` rule for them. */
async function theirOrders() {
	return visibleOrNone("order", "read", await viewerAs("engineer"));
}

/**
 * The orders the signed-in customer's contact reads (the access registry's `order` rule for them:
 * their customer's, at their sites), as a condition on an `activity` entry.
 */
async function customerActivity(): Promise<CustomerActivity> {
	const access = await currentCustomer();
	const theirs = db
		.select({ id: order.id })
		.from(order)
		.where(
			and(
				eq(order.id, subjectNumber),
				await visibleOrNone("order", "read", { audience: "customer", access }),
			),
		);
	return {
		customerId: access.customer.id,
		aboutApproval: sql`exists ${db
			.select({ id: orderCorrection.orderId })
			.from(orderCorrection)
			.where(
				and(
					inTenant(orderCorrection),
					eq(orderCorrection.orderId, subjectNumber),
					sql`json_extract(${orderCorrection.proposal},'$.customerId')=${access.customer.id}`,
					access.siteIds === null
						? undefined
						: sql`json_array_length(${orderCorrection.proposal},'$.siteIds') > 0 and not exists (select 1 from json_each(${orderCorrection.proposal},'$.siteIds') s where s.value not in (select value from json_each(${JSON.stringify(access.siteIds)})))`,
				),
			)}`,
		aboutTheirOrder: sql`(${activity.subjectType} = ${literal("order")} and exists ${theirs})`,
	};
}

/**
 * The signed-in user's notifications in the current tenant, of `audience`. Everything it needs from
 * the request (the tenant, the user, the modules, the rules' conditions) is read here, once, so a
 * live query can ask again after each change, outside the request's own context. The rules'
 * conditions are one `case`, built once: the first rule that matches gives the category.
 */
export async function notificationsFor(audience: NotificationAudience): Promise<Notifications> {
	const { organizationId, user, modules } = currentTenant();
	const rules = rulesFor(audience, modules);
	const context = {
		userId: user.id,
		engineer: audience === "engineer" ? await engineerActivity(await theirOrders()) : null,
		customer: audience === "customer" ? await customerActivity() : null,
	};
	const category = sql<NotificationCategory | null>`case ${sql.join(
		rules.map((rule) => sql`when ${rule.where(context)} then ${literal(rule.category)}`),
		sql` `,
	)} end`;
	// The tenant the request admitted, as `inTenant()` reads it (here once, for later answers too).
	// In the office, only about records of the types the member reads, as in the log: a manager's types
	// ring no planner's bell. The portals' rules pick their own person's records themselves.
	const ofTenant = and(
		eq(activity.organizationId, organizationId),
		audience === "office" ? inList(activity.subjectType, await readableTypes()) : undefined,
	);

	async function lastSeen() {
		const [row] = await db
			.select({ id: notificationSeen.lastSeenActivityId })
			.from(notificationSeen)
			.where(
				and(
					eq(notificationSeen.organizationId, organizationId),
					eq(notificationSeen.userId, user.id),
				),
			);
		return row?.id ?? 0;
	}

	async function matching(limit: number, after = 0) {
		if (!rules.length) return [];
		const since = Temporal.Now.instant().subtract({ hours: 24 * NOTIFICATION_DAYS });
		const candidates = db
			.select({ id: activity.id, category: category.as("category") })
			.from(activity)
			.where(
				and(
					ofTenant,
					stillStands(activity),
					// Never the user's own. System entries have no user.
					or(isNull(activity.userId), ne(activity.userId, user.id)),
					gte(activity.createdAt, since),
					after ? gt(activity.id, after) : undefined,
				),
			)
			.as("candidates");
		const found = await db
			.select({ id: candidates.id, category: candidates.category })
			.from(candidates)
			.where(isNotNull(candidates.category))
			.orderBy(desc(candidates.id))
			.limit(limit);
		return found as { id: number; category: NotificationCategory }[];
	}

	return {
		lastSeen,
		matching,
		async unread() {
			const found = await matching(UNREAD_CAP + 1, await lastSeen());
			return { count: found.length, newest: found[0]?.id ?? null };
		},
	};
}

/** The fields of an order's change a customer's contact reads in their tray. */
const customerFields = ["status", "scheduledFor"];

/**
 * An entry as a customer's contact reads it: made by the tenant (not by whom in it: the portal
 * names the engineer by first name only, and no planner), with only its changes of status and of
 * when it's planned for (no prices, engineers or notes), and its note only when it's a rejection's
 * reason, which the portal shows them anyway.
 */
function asCustomerReads(row: typeof activity.$inferSelect): typeof activity.$inferSelect {
	const changes = row.changes
		? Object.fromEntries(
				Object.entries(row.changes).filter(([field]) => customerFields.includes(field)),
			)
		: null;
	return {
		...row,
		userId: null,
		userName: currentTenant().name,
		changes,
		note: row.action === "rejected" ? row.note : null,
	};
}

/**
 * The tray: the newest notifications for the signed-in user (at most `TRAY_SIZE`), as the feed
 * presents them, each with its category and whether it's unread, and how far they had read.
 */
export async function notificationTray(audience: NotificationAudience): Promise<{
	entries: NotificationEntry[];
	lastSeen: number;
}> {
	const notifications = await notificationsFor(audience);
	const [found, seen] = await Promise.all([
		notifications.matching(TRAY_SIZE),
		notifications.lastSeen(),
	]);
	const entries = await presentNotifications(audience, found);
	return { entries: entries.map((each) => ({ ...each, unread: each.id > seen })), lastSeen: seen };
}

/** What `matching()` found, newest first, as `audience` reads it. */
export async function presentNotifications(
	audience: NotificationAudience,
	found: { id: number; category: NotificationCategory }[],
): Promise<Omit<NotificationEntry, "unread">[]> {
	if (!found.length) return [];
	const rows = await db
		.select()
		.from(activity)
		.where(
			and(
				inTenant(activity),
				inList(
					activity.id,
					found.map((each) => each.id),
				),
			),
		)
		.orderBy(desc(activity.id));
	const categories = new Map(found.map((each) => [each.id, each.category]));
	const entries = await present(audience === "customer" ? rows.map(asCustomerReads) : rows);
	return entries.map((entry) => ({ ...entry, category: categories.get(entry.id)! }));
}

/**
 * Marks the signed-in user's notifications read up to entry `upToId` (the newest the tray showed,
 * so one that came in while it was open stays unread). Never back: an older id leaves it as it is.
 * A 404 when the entry isn't the tenant's.
 */
export async function markSeenUpTo(upToId: number) {
	const { organizationId, user } = currentTenant();
	const entry = orNotFound(
		await db.select({ id: activity.id }).from(activity).where(idInTenant(activity, upToId)),
		m.common_error_not_found(),
	);
	await db
		.insert(notificationSeen)
		.values({ organizationId, userId: user.id, lastSeenActivityId: entry.id })
		.onConflictDoUpdate({
			target: [notificationSeen.organizationId, notificationSeen.userId],
			set: {
				lastSeenActivityId: sql`max(${notificationSeen.lastSeenActivityId}, excluded.last_seen_activity_id)`,
				updatedAt: Temporal.Now.instant(),
			},
		});
}
