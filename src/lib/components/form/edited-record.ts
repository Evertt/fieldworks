/** What `EditedRecord` and the `RecordForm` in it share. */
import { createContext } from "svelte";

const [getReload, setReload, reloadSet] = createContext<() => Promise<void>>();

/** Gives the form inside the way to load the record's latest version. */
export const provideReload = setReload;

/** How the page loads the record's latest version; none outside an `EditedRecord`. */
export const useReload = () => (reloadSet() ? getReload() : undefined);

/**
 * Whether this is the server's render of a page or its hydration, not one the browser went to
 * later (the root layout sets `data-hydrated` once the first page is interactive).
 */
export const isFirstPage = () =>
	typeof document === "undefined" || !("hydrated" in document.documentElement.dataset);
