/**
 * The office's search (Ctrl+K, `src/routes/(app)/search.svelte`): the kinds of records it finds. The
 * core's are in `./server/search.ts`; a module adds its own here, in its `server/index.ts`:
 *
 * ```ts
 * contribute(searchSources, () => [
 * 	{ section: "contracts", subject: "contract", records: contractRecords() },
 * ]);
 * ```
 *
 * A module that's off adds none (the kernel asks only the modules that are on). What the search
 * opens and starts besides records follows from the navigation (`src/routes/(app)/office-nav.ts`).
 */
import type { LoggedType } from "#lib/activity/index.ts";
import { defineCollector } from "#lib/extensions/define.ts";
// Only the type: this file is isomorphic.
import type { RecordSource } from "#lib/server/lists/index.ts";

/** A kind of records the search finds. */
export interface SearchSource {
	/** The section they're in, by its entry in the sidebar: a core one's id, or the module's. */
	section: string;
	/** Their type in the activity log, which knows the page of each (`href`, `subjectHref()`). */
	subject: LoggedType;
	/** The tenant's records, as a list's filter offers them; `value` is what their page is found by. */
	records: RecordSource;
}

/** The modules' records in the office's search. A module that fails is left out (and logged). */
export const searchSources = defineCollector<void, SearchSource[]>("search.sources", {
	onError: "skip",
	now: true,
});
