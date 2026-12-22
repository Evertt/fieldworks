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
 * A draft is kept until the server accepted it, also while it's being saved: the page is left
 * before the answer is known, by the redirect after saving as much as by the user.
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
import * as v from "valibot";

/** What the snapshot needs of a remote form (SvelteKit's `RemoteForm`). */
interface SnapshotForm {
	readonly fields: { value(): unknown; set(value: never): unknown };
}

const filledSchema = v.object({ id: v.number(), version: v.number() });
/** The record a form was filled from, and its version then. */
export type Filled = v.InferOutput<typeof filledSchema>;

/** A draft as it's stored; an earlier version of the app may have stored something else. */
const draftSchema = v.object({
	/** Its name, to tell once it was saved. */
	name: v.string(),
	filled: v.nullable(filledSchema),
	input: v.nullable(v.record(v.string(), v.unknown())),
	parts: v.record(v.string(), v.unknown()),
});
type Draft = v.InferOutput<typeof draftSchema>;

interface Part {
	id: string;
	/** What was changed in it; `null` if nothing was. */
	capture: () => unknown;
	restore: (value: never) => void;
}

const [getAddPart, setAddPart] = createContext<(part: Part) => () => void>();

/** The drafts the server accepted, by name: stored where the drafts are, as they outlive a reload. */
const savedKey = "saved-drafts";
const saved = new Set<string>(browser ? readSaved() : []);

function readSaved(): string[] {
	try {
		return JSON.parse(sessionStorage.getItem(savedKey) ?? "[]") as string[];
	} catch {
		return [];
	}
}

function markSaved(name: string) {
	saved.add(name);
	try {
		sessionStorage.setItem(savedKey, JSON.stringify([...saved]));
	} catch {
		// No storage: then the drafts don't outlive a reload either.
	}
}

/** Keeps the form's draft (see above). Answers what to call once the server saved it. */
export function formSnapshot(
	id: string,
	form: () => SnapshotForm,
	/** What a form that checks its record's version was filled from, which comes back with a draft. */
	filled: { current: Filled | undefined },
): () => void {
	let name: string = crypto.randomUUID();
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
			const typed = form().fields.value() as Record<string, unknown> | undefined;
			const input = typed && Object.keys(typed).length ? typed : null;
			const changed = new Map(waiting);
			for (const part of parts.values()) {
				const value = part.capture();
				if (value !== null) changed.set(part.id, value);
			}
			if (!input && !changed.size) return null;
			return {
				name,
				filled: filled.current ?? null,
				input,
				parts: Object.fromEntries(changed),
			};
		},
		restore: (draft) => {
			// What was typed without its version could overwrite what changed since.
			if (!v.is(draftSchema, draft) || !draft.filled !== !filled.current) return;
			if (saved.has(draft.name)) return;
			// The same draft still: it may be accepted yet, if the page was left while it was being saved.
			name = draft.name;
			filled.current = draft.filled ?? undefined;
			if (draft.input) form().fields.set(draft.input as never);
			for (const [part, value] of Object.entries(draft.parts)) {
				if (parts.has(part)) parts.get(part)!.restore(value as never);
				else waiting.set(part, value);
			}
		},
	});
	return () => markSaved(name);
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
