/**
 * Who in an office tab watches which record, and telling them when it changes: `ChangeFeed` takes
 * the answers of the tab's one feed of the tenant's changes (`watchTenantChanges`) and calls the
 * listeners of each changed record. `change-feed.svelte.ts` connects it to the feed and to the
 * components (`onRecordChange()`).
 *
 * One live query, whose key never changes, instead of one per record: SvelteKit closes a live
 * query's stream only once the browser has collected its last handle, so a page's streams outlived
 * it, and over HTTP/1.1 they took the connections the next page needed
 * (`docs/upstream-bugs/README.md`, 14). A listener comes and goes with its component instead.
 */
import {
	ACCESS_REVOKED,
	type ChangeStream,
	changeStreams,
	isGone,
	type LoggedType,
	type TenantChange,
	type TenantChanges,
} from "#lib/activity/index.ts";

/** A record of the tenant, as the activity log names it. */
export interface Subject {
	type: LoggedType;
	id: string | number;
}

/** What a component follows: a record, or only one of its streams (`actionPolicy()`). */
export interface Followed extends Subject {
	stream?: ChangeStream;
}

/**
 * Called with each change to the record, or with `null` for one the feed can't tell, made before
 * it was watching (after the component read the record, or while the feed reconnected). `at` is
 * when it was made, or 0 when there may be none: the record never changed, or can't be read any more.
 */
export type ChangeListener = (change: TenantChange | null, at: number) => void;

interface Subscriber {
	subject: Followed;
	listener: ChangeListener;
	/** Up to when (the server's clock) its changes have been told, or not known yet. */
	known: number | undefined;
	/** Whether it has been told within a stream, not only read before one (set by `#catchUp`). */
	following?: boolean;
}

const keyOf = (subject: { type: string; id: string | number | null }) =>
	`${subject.type}/${subject.id}`;

/** Whether the viewer can't read the record after this change: it's gone, or no longer theirs. */
const endsReading = ({ action }: TenantChange) => isGone(action) || action === ACCESS_REVOKED;

export class ChangeFeed {
	readonly #subscribers = new Map<string, Set<Subscriber>>();
	/** The listeners of every change (`subscribeAll()`), and up to when they've been told. */
	readonly #everything = new Set<{
		listener: (change: TenantChange | null) => void;
		known: number | undefined;
	}>();
	/** The feed's latest answer. */
	#latest: TenantChanges | undefined;
	/**
	 * The latest change the feed told of each record's streams, also while no one watched it: a page
	 * that comes back to it with what it read before (a cached query) hears of it.
	 */
	readonly #lastChanges = new Map<string, TenantChange>();
	/**
	 * When records last changed before the feed's stream started, as asked (`#changedAt`), by
	 * record: asked once per stream.
	 */
	readonly #changedBefore = new Map<string, Promise<number>>();
	readonly #changedAt: (subject: Subject) => Promise<number>;

	/** @param changedAt When a record last changed, asked afresh, for what the feed can't tell. */
	constructor(changedAt: (subject: Subject) => Promise<number>) {
		this.#changedAt = changedAt;
	}

	/**
	 * Calls `listener` on each change to `subject` (in its `stream`, if given) from now on, until the returned function is
	 * called. With `readTime` (when the component read the record, `readAt()` on the server), also
	 * for a change made since then.
	 */
	subscribe(subject: Followed, listener: ChangeListener, readTime?: number) {
		const latest = this.#latest;
		const subscriber: Subscriber = { subject, listener, known: readTime ?? latest?.now };
		const key = keyOf(subject);
		let subscribers = this.#subscribers.get(key);
		if (!subscribers) this.#subscribers.set(key, (subscribers = new Set()));
		subscribers.add(subscriber);
		if (latest) this.#catchUp(subscriber, latest);
		return () => {
			subscribers.delete(subscriber);
			if (!subscribers.size && this.#subscribers.get(key) === subscribers) {
				this.#subscribers.delete(key);
			}
		};
	}

	/**
	 * Calls `listener` on each change the feed tells from now on (to any record, or to a type's),
	 * until the returned function is called: for a page that shows the whole log. With `null` once the
	 * feed reconnected: there may have been changes meanwhile, which it can't tell.
	 */
	subscribeAll(listener: (change: TenantChange | null) => void) {
		const subscriber = { listener, known: this.#latest?.now };
		this.#everything.add(subscriber);
		return () => {
			this.#everything.delete(subscriber);
		};
	}

	/** Takes the feed's latest answer (a live query's `current`, so some may have been skipped). */
	receive(answer: TenantChanges) {
		const reconnected = this.#latest !== undefined && answer.since !== this.#latest.since;
		// Another stream: what was asked about before the last one is asked again.
		if (reconnected) this.#changedBefore.clear();
		this.#latest = answer;
		for (const change of answer.changes) {
			if (change.id === null) continue;
			const key = `${keyOf(change)}/${change.stream}`;
			if (change.at > (this.#lastChanges.get(key)?.at ?? 0)) this.#lastChanges.set(key, change);
		}
		// The followers of a record that ended come first: a page that leaves on it can keep what else
		// it follows (the order's customer) from refreshing it into a 404.
		const ended = new Set(answer.changes.filter(endsReading).map(keyOf));
		const byEnded = [...this.#subscribers].toSorted(
			([a], [b]) => Number(ended.has(b)) - Number(ended.has(a)),
		);
		for (const [, subscribers] of byEnded) {
			for (const subscriber of subscribers) {
				// Subscribed before the feed's first answer, without a read time: from now on.
				subscriber.known ??= answer.since;
				this.#catchUp(subscriber, answer);
			}
		}
		for (const subscriber of this.#everything) {
			const from = (subscriber.known ??= answer.since);
			subscriber.known = Math.max(from, answer.now);
			if (reconnected && from < answer.since) subscriber.listener(null);
			for (const change of answer.changes) if (change.at > from) subscriber.listener(change);
		}
	}

	/**
	 * The latest change in each stream that `subject` follows, of those made after `from`, oldest
	 * first; only the one that ended the viewer's reading, if any did, whichever stream is followed
	 * (a refresh would be a 404).
	 */
	#newsOf({ stream, ...record }: Followed, from: number) {
		const news = changeStreams
			.map((one) => this.#lastChanges.get(`${keyOf(record)}/${one}`))
			.filter((change) => change !== undefined && change.at > from) as TenantChange[];
		const end = news.find(endsReading);
		if (end) return [end];
		return news
			.filter((change) => !stream || change.stream === stream)
			.toSorted((a, b) => a.at - b.at);
	}

	/** Tells `subscriber` of what it hasn't heard of yet, up to `answer`. */
	#catchUp(subscriber: Subscriber, answer: TenantChanges) {
		const from = subscriber.known!;
		// Followed through a stream already (told up to a point within one), not just read before it.
		const following = subscriber.following === true;
		if (from >= answer.since) subscriber.following = true;
		subscriber.known = Math.max(from, answer.now);
		const key = keyOf(subscriber.subject);
		const news = this.#newsOf(subscriber.subject, from);
		if (news.length) {
			for (const change of news) subscriber.listener(change, change.at);
		} else if (from < answer.since) {
			// Read before the stream started (the page's first load, or while it reconnected).
			let asked = this.#changedBefore.get(key);
			if (!asked) {
				const { type, id } = subscriber.subject;
				asked = this.#changedAt({ type, id }).catch(() => 0);
				this.#changedBefore.set(key, asked);
			}
			// A record that never changed (0) is also one the viewer may no longer read (`getRecordChangedAt`
			// answers 0 for both, so as not to tell they exist): for a listener that followed it through
			// an earlier stream, the page looks again, and its query says (an order taken off an
			// engineer who was offline: a 404). A first load read fresh data, so 0 needs no look.
			void asked.then((at) => {
				if ((at > from || (at === 0 && following)) && this.#subscribers.get(key)?.has(subscriber)) {
					subscriber.listener(null, at);
				}
			});
		}
	}
}
