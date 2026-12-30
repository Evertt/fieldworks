/**
 * A shell's feed of the tenant's changes, as its tab hears them: `liveFeed()` on the server
 * (`#lib/server/live.ts`) answers it, `ChangeFeed` (`#lib/components/activity/change-feed.ts`)
 * tells the components that follow a record. The office's is `watchTenantChanges`, the engineer
 * portal's `watchFieldChanges` and the customer portal's `watchPortalChanges` (all through `feedFor()`).
 */
import type { ChangeStream } from "./policy.ts";
import type { ChangeType } from "./subjects.ts";

/** One of `liveFeed()`'s answers. */
export interface FeedAnswer<T> {
	/**
	 * The organization whose changes these are: the user's current one, when the stream opened. A tab
	 * that asks again may get another's (they were removed from the one it shows, or switched).
	 */
	organizationId: string;
	/** The user's roles and the modules that were on when the stream opened, to compare as it is. */
	access: string;
	/** When this stream started watching (epoch ms, the server's clock): it has every change since. */
	since: number;
	/**
	 * The time of the last change it took in (`since` before any): the changes up to then are in this
	 * answer or an earlier one, the later ones in the next.
	 */
	now: number;
	/**
	 * The changes told in the last `FEED_WINDOW` ms (`#lib/server/live.ts`), the latest of each record's
	 * streams, oldest first.
	 */
	changes: T[];
}

/** A change to one of the tenant's records, as a tab's feed tells it. */
export interface TenantChange {
	/** E.g. `order`. */
	type: ChangeType;
	/** The record's id, as text; `null` for a change announced for its type only. */
	id: string | null;
	/** What was done, e.g. `updated` (an activity action). */
	action: string;
	/** Which of the record's streams it's in (`actionPolicy()`). */
	stream: ChangeStream;
	/** Who did it, `""` for the system. */
	name: string;
	/** Whether the signed-in user did it. */
	mine: boolean;
	/** When (epoch ms, the server's clock). */
	at: number;
}

/** One of a shell's feed's answers. */
export type TenantChanges = FeedAnswer<TenantChange>;
