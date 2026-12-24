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
	#open = $state(false);
	// Only opening or closing takes a new snapshot. Live refreshes leave it alone.
	#held = $derived(
		this.open ? untrack(() => ({ record: this.#latest(), key: crypto.randomUUID() })) : undefined,
	);

	constructor(latest: () => T, opened?: () => boolean) {
		this.#latest = latest;
		this.#opened = opened;
	}

	/** Whether the dialog is open: bind its `open` to it. */
	get open() {
		return this.#opened?.() ?? this.#open;
	}

	set open(open: boolean) {
		this.#open = open;
	}

	/** Kit keeps cancelled input under the form key. Each opening gets a fresh instance. */
	get key() {
		return this.#held?.key ?? "closed";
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
