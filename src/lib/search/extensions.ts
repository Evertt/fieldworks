/**
 * The office's search (Ctrl+K, `src/routes/office/search.svelte`): the kinds of records it finds. The
 * core's are in `./server/search.ts`; a module adds its own here, in its `server/index.ts`:
 *
 * ```ts
 * contribute(searchSources, () => [contractSearch()]);
 * ```
 *
 * A module that's off adds none (the kernel asks only the modules that are on). What the search
 * opens and starts besides records follows from the navigation (`src/routes/office/office-nav.ts`).
 */
import type { LoggedType } from "#lib/activity/index.ts";
import type { List, ListMode } from "#lib/components/data-table/list-definition.ts";
import { defineCollector } from "#lib/extensions/define.ts";
import type { ModuleId } from "#lib/modules/ids.ts";
import type { CoreNavId } from "#lib/modules/nav.ts";
// Only the type: this file is isomorphic.
import type { RecordSource } from "#lib/server/lists/index.ts";

/** A kind of records the search finds. */
export interface SearchSource {
	/** The section they're in, by its entry in the sidebar: a core one's id, or the module's. */
	section: CoreNavId | ModuleId;
	/** Their type in the activity log, which knows the page of each (`href`, `subjectHref()`). */
	subject: LoggedType;
	/** The section's list, for the link to everything found: it finds what `records` does. */
	list: Pick<List<unknown, ListMode>, "urlSpec">;
	/**
	 * The tenant's records, made from the list's SQL if it has any (`listRecords()`), so both find the
	 * same; `value` is what their page is found by.
	 */
	records: RecordSource;
}

/**
 * The modules' records in the office's search. A module that fails, here or once its records are
 * asked for, is left out (and logged).
 */
export const searchSources = defineCollector<void, SearchSource[]>("search.sources", {
	onError: "skip",
	now: true,
});
