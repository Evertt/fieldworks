/**
 * The forms that could lose work if this job (or a checklist on it) were completed now.
 * The module owns its draft, validation and remote form. The page can bring it into view,
 * submit that same form or ask it to restore the saved values.
 */
import { watch } from "runed";
import { createContext, onMount } from "svelte";
import type { Attachment } from "svelte/attachments";
import { SvelteSet } from "svelte/reactivity";

import { ran, submitted } from "#lib/components/form/submitted.ts";
import type { ConnectionFailure } from "#lib/errors/classify.ts";

import { VisitSuggestions } from "./visit-suggestions.svelte.ts";

interface Edit {
	part?: "work" | "notes" | "photos";
	label: () => string;
	detail?: () => string;
	point?: () => number;
	/** A shared report must be saved or discarded before completing this job. */
	beforeCompletion?: boolean;
	dirty: () => boolean;
	pending: () => number | boolean;
	canSave?: () => boolean;
	/** An online check after a lost response. Never replay a mutation to check it. */
	checkSaved?: () => Promise<unknown>;
	/** A save that may have changed what the customer signs must be checked first. */
	verifyBeforeDiscard?: boolean;
	discard: () => void;
}

export interface VisitEdit extends Edit {
	target: () => HTMLElement | null;
	submit: () => boolean;
	readonly failed: boolean;
	readonly disconnected?: ConnectionFailure;
}

const [current, provide] = createContext<{
	forms: SvelteSet<VisitEdit>;
	suggestions: VisitSuggestions;
	changed: () => void;
	invalidate: (reason: string) => void;
}>();

export const visitSuggestions = () => current().suggestions;

export function provideVisitEdits(changed: () => void, invalidate: (reason: string) => void) {
	const forms = new SvelteSet<VisitEdit>();
	provide({ forms, changed, invalidate, suggestions: new VisitSuggestions() });
	return () => {
		const edits = [...forms].filter(needsAttention);
		return edits.find((entry) => entry.beforeCompletion) ?? edits[0];
	};
}

/** Compare only saved work, ignoring refreshes and successful saves of the same values.
 * A form submission can dismiss an old refusal without invalidating either signature. */
export function watchSignedWork(reason: () => string, read: () => unknown) {
	const { invalidate } = current();
	watch.pre(
		() => JSON.stringify(read()),
		(next, before) => {
			if (next !== before) invalidate(reason());
		},
		{ lazy: true },
	);
}

/** Row order and database bookkeeping aren't part of the work. Preserve duplicate rows. */
export function signedRows<T>(rows: readonly T[], facts: (row: T) => readonly unknown[]) {
	return rows.map((row) => JSON.stringify(facts(row))).sort();
}

const needsAttention = (edit: VisitEdit) =>
	edit.pending() || edit.dirty() || (edit.checkSaved && edit.disconnected?.outcome === "unknown");

/** Some contributors autosave individual fields without a form. Their own queue
 * knows which field still needs attention and how to retry just those edits. */
export function visitDraft(edit: VisitEdit) {
	const { forms } = current();
	onMount(() => {
		forms.add(edit);
		return () => {
			forms.delete(edit);
		};
	});
}

/** Only surface unsaved defects belonging to this checklist. */
export function pointEdits() {
	const { forms } = current();
	return (ids: readonly number[]) =>
		[...forms].find((edit) => edit.point && ids.includes(edit.point()) && needsAttention(edit));
}

export function visitForm(edit: Edit) {
	const { forms, changed } = current();
	let failed = $state(false);
	let disconnected = $state.raw<ConnectionFailure>();
	let checking = $state(false);
	const uncertain = () => disconnected?.outcome === "unknown" && !!edit.checkSaved;
	async function checkSaved() {
		if (!edit.checkSaved || !uncertain() || checking) return;
		checking = true;
		if (await ran(edit.checkSaved)) {
			disconnected = undefined;
			failed = false;
			changed();
		}
		checking = false;
	}
	const register: Attachment<HTMLFormElement> = (form) => {
		const entry: VisitEdit = {
			...edit,
			pending: () => checking || edit.pending(),
			checkSaved: edit.checkSaved && checkSaved,
			target: () => form,
			submit() {
				if (!form.checkValidity()) return false;
				form.requestSubmit();
				return true;
			},
			get failed() {
				return failed;
			},
			get disconnected() {
				return disconnected;
			},
			discard() {
				if (edit.verifyBeforeDiscard && uncertain()) return;
				failed = false;
				disconnected = undefined;
				edit.discard();
			},
		};
		forms.add(entry);
		return () => {
			forms.delete(entry);
		};
	};
	return {
		register,
		uncertain,
		checkSaved,
		get checking() {
			return checking;
		},
		async save(submit: () => Promise<boolean>) {
			if (uncertain()) return false;
			failed = false;
			disconnected = undefined;
			if (!(await submitted(submit, (error) => (disconnected = error)))) {
				failed = true;
				if (uncertain()) await checkSaved();
				return false;
			}
			if (edit.part !== "notes") changed();
			return true;
		},
	};
}
