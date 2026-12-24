/**
 * What an open dialog shows of a record that stays live behind it: the record as it was when the
 * dialog opened, until it closes. So the version it posts (`refuseIfChanged()`) belongs to what was
 * read and typed, and a change that comes in meanwhile is refused rather than confirmed unseen.
 *
 * ```svelte
 * const shown = new ShownRecord(() => offer);
 * <ConfirmDialog bind:open={shown.open} hidden={{ version: String(shown.record.version) }} … />
 * ```
 */
export class ShownRecord<T> {
	#latest: () => T;
	#open = $state(false);
	#held = $state.raw<T>();

	constructor(latest: () => T) {
		this.#latest = latest;
	}

	/** Whether the dialog is open: bind its `open` to it. */
	get open() {
		return this.#open;
	}

	set open(open: boolean) {
		if (open && !this.#open) this.#held = this.#latest();
		this.#open = open;
	}

	/** The record as the open dialog shows it; the latest while it's closed. */
	get record(): T {
		return this.#open ? (this.#held as T) : this.#latest();
	}
}
