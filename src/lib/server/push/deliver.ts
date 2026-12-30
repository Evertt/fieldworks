/**
 * Push messages: the bell's notifications (`#lib/server/notifications/`), told on the phones and
 * computers whose user turned that on (`push_subscription`). A channel of the same system: after each
 * change the rules are asked again, as each subscriber, for what came in after the last entry that
 * browser was told of, so a message is about nothing the bell wouldn't show them. What they have seen
 * in the bell already isn't sent.
 *
 * An address is a browser's (`browser.ts`) or the iPhone app's (`apple.ts`), and `sendPush()` knows how
 * to reach each. Android's app would be a third kind: what to tell whom stays the same.
 */
import { and, eq, getTableColumns, gt, lt } from "drizzle-orm";

import { actionSentence } from "#lib/activity/index.ts";
import { brand } from "#lib/brand.ts";
import { formatNumber } from "#lib/i18n/index.ts";
import { notificationCategories } from "#lib/notifications/display.ts";
import { m } from "#lib/paraglide/messages.js";
import type { ActivityEntry, SubjectLink } from "#lib/server/activity/index.ts";
import { onAnyChange } from "#lib/server/changes.ts";
import { db } from "#lib/server/db/index.ts";
import { pushSubscription, session } from "#lib/server/db/schema.ts";
import { inLocale } from "#lib/server/locale.ts";
import { notificationsFor, presentNotifications } from "#lib/server/notifications/index.ts";

import { sendsToApps } from "./apple.ts";
import { pushPublicKey } from "./keys.ts";
import type { PushMessage } from "./message.ts";
import { sendPush } from "./send.ts";
import { asSubscriber } from "./subscriber.ts";
import { newestActivity } from "./subscriptions.ts";

/** The most messages one change (a bulk edit, say) sends to a browser: more are told as a number. */
const MOST_AT_ONCE = 3;
/** How long a push service may not know a browser yet that just subscribed. */
const NEW_FOR = { minutes: 1 };
/** The most it counts: one more reads as "9+". */
const MOST_COUNTED = 9;

type Subscription = typeof pushSubscription.$inferSelect;

/** An entry as a sentence, as the bell has it (`activity-sentence.svelte`), without its links. */
function sentence(entry: Pick<ActivityEntry, "user" | "action" | "subject" | "parent">) {
	const named = ({ noun, label }: SubjectLink) => (label ? `${noun} ${label}` : noun);
	const subject = entry.parent
		? m.activity_subject_of_parent({ subject: named(entry.subject), parent: named(entry.parent) })
		: named(entry.subject);
	return actionSentence(entry.action)({ user: entry.user, subject });
}

/** What to tell `subscription`'s user: their notifications after `after`, oldest first. */
async function newsFor(subscription: Subscription): Promise<PushMessage[]> {
	const { locale } = subscription;
	const messages = await asSubscriber(subscription, (audience) =>
		inLocale(locale, async () => {
			const notifications = await notificationsFor(audience);
			const after = Math.max(subscription.lastActivityId, await notifications.lastSeen());
			const found = await notifications.matching(MOST_COUNTED + 1, after);
			if (found.length > MOST_AT_ONCE) {
				const count = found.length > MOST_COUNTED ? `${MOST_COUNTED}+` : formatNumber(found.length);
				const title = brand.name;
				const body = m.common_push_several({ count });
				return [{ title, body, path: "/", tag: "several", locale }];
			}
			const entries = await presentNotifications(audience, found);
			return entries.reverse().map((entry) => ({
				title: notificationCategories[entry.category].label(),
				body: sentence(entry),
				path: `/notifications/${entry.id}`,
				tag: `notification-${entry.id}`,
				locale,
			}));
		}),
	);
	return messages ?? [];
}

/** Sends `subscription`'s browser what's new since the last time. */
async function tell(subscription: Subscription, newest: number) {
	const own = and(
		eq(pushSubscription.id, subscription.id),
		eq(pushSubscription.organizationId, subscription.organizationId),
	);
	const messages = await newsFor(subscription);
	// First, so that a failure sends nothing twice.
	await db
		.update(pushSubscription)
		.set({ lastActivityId: newest })
		.where(and(own, lt(pushSubscription.lastActivityId, newest)));
	for (const message of messages) {
		if ((await sendPush(subscription, message)) === "gone") {
			const isNew = subscription.createdAt.add(NEW_FOR).since(Temporal.Now.instant()).sign > 0;
			if (!isNew) await db.delete(pushSubscription).where(own);
			return;
		}
	}
}

/** Tells every browser of the organization that has push on, and whose user is still signed in there, what's new. */
export async function sendNews(organizationId: string) {
	const subscriptions = await db
		.select(getTableColumns(pushSubscription))
		.from(pushSubscription)
		.innerJoin(session, eq(session.id, pushSubscription.sessionId))
		.where(
			and(
				eq(pushSubscription.organizationId, organizationId),
				// One that ran out stays in the table for a while.
				gt(session.expiresAt, new Date()),
			),
		);
	if (!subscriptions.length) return;
	const newest = await newestActivity(organizationId);
	for (const result of await Promise.allSettled(
		subscriptions.map((subscription) => tell(subscription, newest)),
	)) {
		if (result.status === "rejected") console.error("A push message wasn't sent:", result.reason);
	}
}

/** The organizations being told, and whether something changed again meanwhile. */
const busy = new Map<string, { again: boolean }>();

/**
 * Tells the organization's browsers in a while, one round at a time: a burst of changes is one or two
 * rounds, and two rounds at once would tell the same twice.
 */
async function tellSoon(organizationId: string) {
	const running = busy.get(organizationId);
	if (running) {
		running.again = true;
		return;
	}
	const round = { again: true };
	busy.set(organizationId, round);
	try {
		while (round.again) {
			round.again = false;
			await sendNews(organizationId);
		}
	} catch (error) {
		console.error("The push messages weren't sent:", error);
	} finally {
		busy.delete(organizationId);
	}
}

/**
 * From now on, sends push messages after each change, besides the request that made it: whoever made
 * the change doesn't wait for them (on Cloudflare `waitUntil()` keeps the object there until they're
 * out). Does nothing without `PUSH_KEYS` or `APPLE_PUSH_KEY`.
 */
export function sendPushOnChange() {
	if (!pushPublicKey && !sendsToApps) return;
	onAnyChange((organizationId) => {
		const task = tellSoon(organizationId);
		globalThis.durableRequests?.getStore()?.waitUntil?.(task);
	});
}
