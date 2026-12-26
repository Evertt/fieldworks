/**
 * A tab's one feed of the tenant's changes, for the components that follow a record:
 * `provideChangeFeed()` in a shell's layout opens it (the office's `watchTenantChanges`, the
 * engineer portal's `watchFieldChanges`, the customer portal's `watchPortalChanges`), and
 * `onRecordChange()` / `refreshOnRecordChange()` subscribe a component to a record for as long as
 * it's mounted (`onAnyChange()` to all of them). See `change-feed.ts` for why one feed.
 */
import { createContext, untrack } from "svelte";

import {
	isGone,
	ACCESS_REVOKED,
	type TenantChange,
	type TenantChanges,
} from "#lib/activity/index.ts";

import { getRecordChangedAt } from "./activity.remote.ts";
import { type ChangeListener, ChangeFeed, type Followed } from "./change-feed.ts";

const [getChangeFeed, setChangeFeed] = createContext<ChangeFeed>();

/**
 * Opens the tab's feed for the component's children (a shell): `watch`, the shell's live query of
 * the changes its user may hear of.
 *
 * The server ends the stream when the user's access changes (`#lib/server/streams.ts`), and it
 * asks again. When it's refused then, or answered for another organization, this shell and what it
 * shows are no longer the user's: the tab loads its page again, and the server sends them where they
 * belong. Not when the first request is refused: the page just loaded says so itself.
 */
export function provideChangeFeed(
	watch: () => {
		readonly current: TenantChanges | undefined;
		readonly error: App.Error | undefined;
	},
) {
	const feed = setChangeFeed(
		new ChangeFeed(async (subject) => {
			// Asked afresh: a cached answer would be from an earlier visit.
			const query = getRecordChangedAt(subject);
			await query.refresh();
			return query.current ?? 0;
		}),
	);
	// Made once, so its key and its stream stay as long as the shell.
	const changes = watch();
	let organizationId: string | undefined;
	$effect(() => {
		const answer = changes.current;
		if (!answer) return;
		organizationId ??= answer.organizationId;
		const refused = [401, 403, 404].includes(changes.error?.status ?? 0);
		if (refused || answer.organizationId !== organizationId) location.reload();
		else untrack(() => feed.receive(answer));
	});
}

/**
 * Calls `listener` on each change to the record `subject` gives (none: no record yet; with a
 * `stream`, only those in it: `actionPolicy()`), while the component is mounted (see `ChangeFeed.subscribe()` for `readTime`). Call it while a component
 * initializes, inside a shell with a feed (every shell has one). `listener` runs
 * untracked.
 */
export function onRecordChange(
	subject: () => Followed | false | null | undefined,
	listener: ChangeListener,
	readTime?: () => number,
) {
	const feed = getChangeFeed();
	$effect(() => {
		const watched = subject();
		if (!watched) return;
		return untrack(() =>
			feed.subscribe(watched, (change, at) => untrack(() => listener(change, at)), readTime?.()),
		);
	});
}

/**
 * Calls `refresh` when the record `subject` gives changes, but for its deletion (the page that
 * deleted it goes elsewhere, another's says so: `<ChangedElsewhere>`). With `readTime` (the data's,
 * `readAt()` on the server), also for a change made after the data was read.
 */
export function refreshOnRecordChange(
	subject: () => Followed | false | null | undefined,
	refresh: () => unknown,
	readTime?: () => number,
) {
	onRecordChange(
		subject,
		(change) => {
			if (!isGone(change?.action) && change?.action !== ACCESS_REVOKED) refresh();
		},
		readTime,
	);
}

/**
 * Calls `listener` on each change the tab's feed tells (to any record), while the component is
 * mounted: a page that shows the whole log (`refreshOnActivity()`). With `null` once the feed
 * reconnected, for what it may have missed. Call it while a component initializes, inside a shell
 * with a feed. `listener` runs untracked.
 */
export function onAnyChange(listener: (change: TenantChange | null) => void) {
	const feed = getChangeFeed();
	$effect(() => untrack(() => feed.subscribeAll((change) => untrack(() => listener(change)))));
}
