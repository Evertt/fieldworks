import { Debounced } from "runed";
import { untrack } from "svelte";

/**
 * A search box over options that come from the server (a combobox, a filter's popover, the office's
 * search): it searches while `open`, right away when opened (or when `also` changes), and for
 * `text` once typing pauses. A newer search's answer wins over an older one's; a failed search, or
 * a closed box, keeps what was found before. Bind the box to `text` and its popover to `open`.
 *
 * What was `found` is for what's in the box only once it's no longer `searching`, and hasn't
 * `failed`: until then show it as the old answer it is (dimmed), and say "nothing found" of none.
 */
export class SearchWhileOpen<T> {
	open = $state(false);
	/** What's in the search box. */
	text = $state("");
	readonly #term: Debounced<string>;
	#found = $state.raw<T>();
	/** What the latest search to end was for, and whether it failed. */
	#ended = $state.raw<{ term: string; failed: boolean }>();
	#loading = $state(false);

	constructor(
		find: (term: string) => PromiseLike<T>,
		{ delay = 250, also }: { delay?: number; also?: () => unknown } = {},
	) {
		this.#term = new Debounced(() => this.text.trim(), delay);
		$effect(() => {
			const term = this.#term.current;
			also?.();
			if (!this.open) return;
			let latest = true;
			this.#loading = true;
			const end = (failed: boolean) => {
				this.#ended = { term, failed };
				this.#loading = false;
			};
			// `async`, so that a `find` that throws at once fails the search too.
			untrack(async () => find(term)).then(
				(found) => {
					if (!latest) return;
					this.#found = found;
					end(false);
				},
				() => latest && end(true),
			);
			return () => {
				latest = false;
				this.#loading = false;
			};
		});
	}

	/** What the latest search found, if any yet. */
	get found() {
		return this.#found;
	}

	/** Whether what's in the box is still to be searched for: typing hasn't paused, or no answer yet. */
	get searching() {
		return this.open && (this.#loading || this.#ended?.term !== this.text.trim());
	}

	/** Whether the search for what's in the box failed: what was `found` is an earlier one's. */
	get failed() {
		return !this.searching && this.#ended?.failed === true;
	}

	/** Empties the search box, so the next search is for everything. */
	clear() {
		this.text = "";
		this.#term.setImmediately("");
	}
}
