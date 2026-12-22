/** What `EditedRecord` and the `RecordForm` in it share. */
import { createContext } from "svelte";

import { ran } from "./submitted.ts";

/**
 * Loading the record's latest version, or saving it: one at a time. A reload would drop what a
 * save under way answers, and what's typed during a reload would go with the form.
 */
export class Reload {
	/** Whether it's loading: the form can't be used then. */
	loading = $state(false);
	/** Whether the form is being submitted, as the form sets it: there's no reloading then. */
	saving = $state(false);
	#load: () => Promise<void>;

	constructor(load: () => Promise<void>) {
		this.#load = load;
	}

	/** Loads the latest version, or says why it failed and leaves the form as it was: whether it did. */
	async run() {
		if (this.loading || this.saving) return false;
		this.loading = true;
		const loaded = await ran(this.#load);
		this.loading = false;
		return loaded;
	}
}

const [getReload, setReload, reloadSet] = createContext<Reload>();

/** Gives the form inside the way to load the record's latest version. */
export const provideReload = setReload;

/** The page's way to load the record's latest version; none outside an `EditedRecord`. */
export const useReload = () => (reloadSet() ? getReload() : undefined);

/**
 * Whether this is the server's render of a page or its hydration, not one the browser went to
 * later (the root layout sets `data-hydrated` once the first page is interactive).
 */
export const isFirstPage = () =>
	typeof document === "undefined" || !("hydrated" in document.documentElement.dataset);
