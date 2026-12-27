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
 * A draft comes back unless the server has it: exactly that draft was sent, and accepted. As the
 * page may be left before the answer is known (the redirect after saving does), a draft says which
 * submission sent it, and what became of that is looked up on coming back:
 * - not sent, or changed since: it comes back;
 * - refused, or failed: it comes back;
 * - still being sent: it comes back, unless the page was loaded afresh meanwhile. Then the answer
 *   never arrives, and sending it again could create a record twice;
 * - accepted: it doesn't.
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
	readonly fields: {
		value(): unknown;
		set(value: never): unknown;
		allIssues(): unknown[] | undefined;
	};
}

const filledSchema = v.object({ id: v.number(), version: v.number() });
/** The record a form was filled from, and its version then. */
export type Filled = v.InferOutput<typeof filledSchema>;

/** A draft as it's stored; an earlier version of the app may have stored something else. */
const draftSchema = v.object({
	/** The submission that sent exactly this, if any. */
	sent: v.nullable(v.string()),
	filled: v.nullable(filledSchema),
	input: v.nullable(v.record(v.string(), v.unknown())),
	parts: v.record(v.string(), v.unknown()),
});
type Draft = v.InferOutput<typeof draftSchema>;

/** Reopen the very same form and part snapshots from another entry in this shell. */
export interface ContinueForm {
	keep(draft: Draft): void;
	allow(draft: Draft): boolean;
	connect(restore: (draft: Draft) => void): void;
}
export type FormDraft = Draft;

interface Part {
	id: string;
	/** What was changed in it; `null` if nothing was. */
	capture: () => unknown;
	restore: (value: never) => void;
}

const [getAddPart, setAddPart] = createContext<(part: Part) => () => void>();

/** The submissions that weren't refused, stored where the drafts are, as those outlive a reload. */
const storageKey = "sent-drafts";
const submissions = new Set<string>(browser ? readSubmissions() : []);
/** Those of them this page still awaits the answer to. */
const awaited = new Set<string>();
/**
 * Whether the page may be unloading, which breaks off its requests: they fail, though the server may
 * have accepted them. An acceptance or a refusal (which has issues) is still the server's answer.
 * Any other failure counts only after `unloadTime`: a page that's gone by then never gets there, and
 * one that's still there wasn't unloading (a download, a cancelled navigation). It's long because
 * the page stays alive for as long as a slow server takes to answer with the next one.
 */
let unloading = false;
const unloadTime = 60_000;
if (browser) addEventListener("beforeunload", () => (unloading = true));

function readSubmissions(): string[] {
	try {
		return JSON.parse(sessionStorage.getItem(storageKey) ?? "[]") as string[];
	} catch {
		return [];
	}
}

function storeSubmissions() {
	try {
		sessionStorage.setItem(storageKey, JSON.stringify([...submissions]));
	} catch {
		// No storage: then the drafts don't outlive a reload either.
	}
}

/** The input without its files, which `sessionStorage` can't keep: they're chosen again. */
const withoutFiles = (input: Record<string, unknown>) =>
	Object.fromEntries(
		Object.entries(input).filter(
			([, value]) => ![value].flat().some((each) => each instanceof File),
		),
	);

const snapshotId = (id: string) => `form:${id}`;

/**
 * Keeps the draft of the form `id` as it was stored, for as long as the form isn't there yet: its
 * own `formSnapshot()` brings it back. Call it while a component initializes that goes when the form
 * comes (`held-draft.svelte`).
 */
export function holdDraft(id: string) {
	let held: unknown = null;
	snapshot({
		id: snapshotId(id),
		capture: () => held,
		restore: (stored) => (held = stored),
	});
}

/**
 * Keeps the form's draft (see above). Answers what to call when the form is sent, which answers
 * what to call with whether the server accepted it.
 */
export function formSnapshot(
	id: string,
	form: () => SnapshotForm,
	/** What a form that checks its record's version was filled from, which comes back with a draft. */
	filled: { current: Filled | undefined },
	continuation?: ContinueForm,
): () => (accepted: boolean) => void {
	/** The last submission of this draft, and what it sent. */
	let sent: { id: string; content: string } | undefined;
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

	/** What's typed; `null` if nothing is. */
	function typed(): Omit<Draft, "sent"> | null {
		const value = form().fields.value() as Record<string, unknown> | undefined;
		const kept = value && withoutFiles(value);
		const input = kept && Object.keys(kept).length ? kept : null;
		const changed = new Map(waiting);
		for (const part of parts.values()) {
			const rows = part.capture();
			if (rows !== null) changed.set(part.id, rows);
		}
		if (!input && !changed.size) return null;
		return { filled: filled.current ?? null, input, parts: Object.fromEntries(changed) };
	}

	// A form keeps its input for as long as the tab is open, also once the page is left (or the
	// record saved): start afresh, unless the snapshot brings this visit's input back.
	if (browser) form().fields.set({} as never);
	/**
	 * Whether a history entry of this visit was left with the form still there: a step of it, or a
	 * dialog's. Going back to one restores what was typed by then, which is older than what's here.
	 */
	let left = false;
	function restore(stored: Draft | null) {
		// What was typed without its version could overwrite what changed since.
		if (!v.is(draftSchema, stored) || stored.filled?.id !== filled.current?.id) return;
		const { sent: submission, ...draft } = stored;
		if (submission && submissions.has(submission) && !awaited.has(submission)) return;
		if (continuation && !continuation.allow(stored)) return;
		sent = submission ? { id: submission, content: JSON.stringify(draft) } : undefined;
		filled.current = draft.filled ?? undefined;
		if (draft.input) form().fields.set(draft.input as never);
		for (const [part, value] of Object.entries(draft.parts)) {
			if (parts.has(part)) parts.get(part)!.restore(value as never);
			else waiting.set(part, value);
		}
	}
	continuation?.connect(restore);
	snapshot<Draft | null>({
		id: snapshotId(id),
		capture: () => {
			left = true;
			const draft = typed();
			if (!draft) return null;
			const stored = { ...draft, sent: sent?.content === JSON.stringify(draft) ? sent.id : null };
			continuation?.keep(stored);
			return stored;
		},
		restore: (stored) => {
			if (!left) restore(stored);
		},
	});

	return () => {
		const submission = crypto.randomUUID();
		const { fields } = form();
		sent = { id: submission, content: JSON.stringify(typed()) };
		submissions.add(submission);
		awaited.add(submission);
		storeSubmissions();
		return (accepted) => {
			if (accepted) {
				awaited.delete(submission);
				return;
			}
			const refused = () => {
				awaited.delete(submission);
				submissions.delete(submission);
				storeSubmissions();
			};
			if (unloading && !fields.allIssues()?.length) setTimeout(refused, unloadTime);
			else refused();
		};
	};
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
