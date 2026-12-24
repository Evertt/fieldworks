import { untrack } from "svelte";

/**
 * What an open dialog shows of a record that stays live behind it: the record as it was when the
 * dialog opened, until it closes. So the version it posts (`refuseIfChanged()`) belongs to what was
 * read and typed, and a change that comes in meanwhile is refused rather than confirmed unseen.
 *
 * ```svelte
 * const shown = new ShownRecord(() => offer);
 * <ConfirmDialog bind:open={shown.open} hidden={{ version: shown.version }} … />
 * ```
 */
export class ShownRecord<T> {
	#latest: () => T;
	#opened?: () => boolean;
	#own = $state.raw<{ record: T; key: string }>();
	/** The last opening's key: not state of its own, it only changes with `#held`. */
	#key = "closed";
	#snapshot() {
		this.#key = crypto.randomUUID();
		return { record: this.#latest(), key: this.#key };
	}
	// An external opener owns its binding. Follow only open/close, never live refreshes.
	#held = $derived(
		this.#opened ? (this.#opened() ? untrack(() => this.#snapshot()) : undefined) : this.#own,
	);

	constructor(latest: () => T, opened?: () => boolean) {
		this.#latest = latest;
		this.#opened = opened;
	}

	/** Whether the dialog is open: bind its `open` to it. */
	get open() {
		return this.#held !== undefined;
	}

	set open(open: boolean) {
		if (open !== this.open) this.#own = open ? this.#snapshot() : undefined;
	}

	/**
	 * Kit keeps cancelled input under the form key, so each opening gets a fresh instance. It stays
	 * that one while the dialog closes: what was typed doesn't jump as it goes.
	 */
	get key() {
		return this.#held?.key ?? this.#key;
	}

	/** Hidden version of the held row, zero for a new record. */
	get version() {
		const row = this.record;
		return row && typeof row === "object" && "version" in row && typeof row.version === "number"
			? String(row.version)
			: "0";
	}

	/** The record as the open dialog shows it; the latest while it's closed. */
	get record(): T {
		return this.#held ? this.#held.record : this.#latest();
	}
}
