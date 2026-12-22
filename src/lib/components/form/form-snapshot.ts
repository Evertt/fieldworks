/**
 * Keeps what's been typed into a remote form and isn't saved yet with the page's history entry
 * (SvelteKit's snapshots), so leaving the page and coming back to it (the back button, or a
 * reload) brings it back instead of losing it. What's kept is one draft: the form's input
 * (`fields.value()`: the fields that were changed), what its parts keep themselves
 * (`partSnapshot()`, e.g. an order's lines) and, for a form that checks its record's version, what
 * it was `filled` from. It's stored in the tab's `sessionStorage`; the rest of the fields show the
 * record as it is now. Call it while the form's component initializes, with an `id` unique on the
 * page.
 *
 * It's one draft because its pieces are only safe together: old lines under a newer version would
 * overwrite what changed in between. So a part never calls SvelteKit's `snapshot()` itself
 * (`src/tests/unit/record-pages.spec.ts`).
 *
 * Not for a form with secrets (a password), which would end up in `sessionStorage`.
 */
import { browser } from "$app/env";
import { snapshot } from "$app/navigation";
import { createContext, onMount } from "svelte";

/** What the snapshot needs of a remote form (SvelteKit's `RemoteForm`). */
interface SnapshotForm {
	readonly pending: number;
	readonly fields: { value(): unknown; set(value: never): unknown };
}

/** The record a form was filled from, and its version then. */
export interface Filled {
	id: number;
	version: number;
}

interface Draft {
	/** The form it was typed in, to tell once that was saved. */
	visit: string;
	filled: Filled | null;
	input: Record<string, unknown> | null;
	parts: Record<string, unknown>;
}

interface Part {
	id: string;
	/** What was changed in it; `null` if nothing was. */
	capture: () => unknown;
	restore: (value: never) => void;
}

const [getAddPart, setAddPart] = createContext<(part: Part) => () => void>();

/** The forms whose draft was saved after it was kept: the page is left before that is known. */
const saved = new Set<string>();

/** Keeps the form's draft (see above). Answers what to call once the server saved it. */
export function formSnapshot(
	id: string,
	form: () => SnapshotForm,
	/** What a form that checks its record's version was filled from, which comes back with a draft. */
	filled?: { current: Filled | undefined },
): () => void {
	const visit = crypto.randomUUID();
	const parts = new Map<string, Part>();
	/** What came back for a part that isn't there (yet): one that has to load, or failed to. */
	const waiting = new Map<string, unknown>();
	setAddPart((part) => {
		parts.set(part.id, part);
		if (waiting.has(part.id)) {
			part.restore(waiting.get(part.id) as never);
			waiting.delete(part.id);
		}
		return () => parts.delete(part.id);
	});

	// A form keeps its input for as long as the tab is open, also once the page is left (or the
	// record saved): start afresh, unless the snapshot brings this visit's input back.
	if (browser) form().fields.set({} as never);
	snapshot<Draft | null>({
		id: `form:${id}`,
		capture: () => {
			const { pending, fields } = form();
			// Leaving while it's being submitted is mostly the redirect after saving. A form that checks
			// the version keeps its draft all the same, as it may be refused, and its version keeps a draft that was saved from being saved again.
			if (pending && !filled?.current) return null;
			const typed = fields.value() as Record<string, unknown> | undefined;
			const input = typed && Object.keys(typed).length ? typed : null;
			const changed = new Map(waiting);
			for (const part of parts.values()) {
				const value = part.capture();
				if (value !== null) changed.set(part.id, value);
			}
			if (!input && !changed.size) return null;
			return {
				visit,
				filled: filled?.current ?? null,
				input,
				parts: Object.fromEntries(changed),
			};
		},
		restore: (draft) => {
			if (!draft || saved.has(draft.visit)) return;
			if (filled?.current && draft.filled) filled.current = draft.filled;
			if (draft.input) form().fields.set(draft.input as never);
			for (const [part, value] of Object.entries(draft.parts)) {
				if (parts.has(part)) parts.get(part)!.restore(value as never);
				else waiting.set(part, value);
			}
		},
	});
	return () => void saved.add(visit);
}

/**
 * Keeps what a part of a `RecordForm` holds outside the form's fields (rows that can be added and
 * removed) in the form's draft. Call it while the part's component initializes.
 */
export function partSnapshot<Value>(part: {
	/** Unique in the form, e.g. `materials:order-lines`. */
	id: string;
	/** What was changed; `null` if nothing was. */
	capture: () => Value | null;
	restore: (value: Value) => void;
}) {
	const add = getAddPart();
	onMount(() => add(part));
}
