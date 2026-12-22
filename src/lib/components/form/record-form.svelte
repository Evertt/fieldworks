<!--
	@component
	The one way to build a record's form (an order's, a customer's): for creating it, or with the
	`record` it edits (whose `id` it submits in a hidden input). The fields go in `children`, in
	`FormSection`s; the form's own problems (none at a field) show below them, then Cancel
	(`cancelHref`) and the submit button (`submitLabel`).

	A form whose save checks the record's version (a `version` field) takes the record's id and
	version once, when it's filled, and keeps them whatever the page reads later: the fields someone
	typed in don't follow the record either, so a newer version would say they saw what they didn't.
	A refusal because of it shows with a button that loads the latest version (see `EditedRecord`,
	which the page puts around the form).

	What's typed and not saved yet comes back with the page (`formSnapshot`, as `snapshot`). Once
	the server accepted it (and redirected to the record), it toasts `done`; if submitting failed,
	`submitted()` toasts why. `preflight` checks the input in the browser before submitting.
-->
<script lang="ts" generics="Form extends RecordFormLike">
	import { snapshot as keep } from "$app/navigation";
	import { type Snippet, untrack } from "svelte";
	import { toast } from "svelte-sonner";

	import { isFirstPage, useReload } from "./edited-record.ts";
	import FormActions from "./form-actions.svelte";
	import { formSnapshot } from "./form-snapshot.ts";
	import type { EditedRecord, RecordFormLike } from "./record-form.ts";
	import { ran, submitted } from "./submitted.ts";

	let {
		form,
		record,
		snapshot,
		submitLabel,
		done,
		cancelHref,
		preflight,
		children,
	}: {
		form: Form;
		/** The record it edits; none for a new one. */
		record?: EditedRecord<Form>;
		/** The form's name on the page, which keeps what's typed with the page's history entry. */
		snapshot: string;
		submitLabel: string;
		/** The toast once the server accepted it, e.g. "Customer saved". */
		done: string;
		cancelHref: string;
		/** A schema the browser checks the input with before submitting. */
		preflight?: Parameters<Form["preflight"]>[0];
		/** The fields, in `FormSection`s. */
		children: Snippet;
	} = $props();

	// Registered once, with the page's history entry: the name doesn't change.
	formSnapshot(
		untrack(() => snapshot),
		() => form,
	);

	/** What the form was filled from, for a form that checks it. */
	let filled = $state.raw(
		untrack(() =>
			record && "version" in record && form.fields.version
				? { id: record.id, version: record.version as number }
				: undefined,
		),
	);
	const edited = $derived(filled ?? record);

	let element: HTMLFormElement | undefined;
	/** Everything the form would submit now, also the inputs a module's part keeps itself. */
	const inputs = () => (element ? JSON.stringify([...new FormData(element)]) : "");
	let untouched = "";
	let restored = false;
	// What's typed comes back with what the form was filled from then, or its save would overwrite
	// what changed since. A form left as it was comes back filled afresh.
	keep<typeof filled | null>({
		id: `form:${untrack(() => snapshot)}:filled`,
		capture: () => {
			const typed = Object.keys((form.fields.value() as object | undefined) ?? {}).length > 0;
			const touched = restored || typed || inputs() !== untouched;
			return filled && !form.pending && touched ? filled : null;
		},
		restore: (from) => {
			if (!from || !filled) return;
			filled = from;
			restored = true;
		},
	});

	const reload = useReload();
	let reloading = $state(false);
	// A remote form keeps its issues once the page is left or its form started afresh, so only
	// those of a submission from this one count (or from the page the server answered with).
	let answered = $state(isFirstPage());
	const outdated = $derived(answered ? form.fields.version?.issues() : undefined);

	const checked = $derived(preflight ? form.preflight(preflight) : form);
</script>

<form
	{...checked.enhance(async ({ submit }) => {
		// On success the server redirects to the record; otherwise the fields show what's wrong.
		answered = false;
		const accepted = await submitted(submit);
		answered = true;
		if (accepted) toast.success(done);
	})}
	{@attach (node) => {
		element = node;
		untouched = inputs();
	}}
	class="flex flex-col gap-6"
>
	<!-- A form that edits a record has its `id` field (`EditedRecord`). -->
	{#if edited && form.fields.id}
		<input {...form.fields.id.as("hidden", String(edited.id))} />
	{/if}
	{#if filled && form.fields.version}
		<input {...form.fields.version.as("hidden", String(filled.version))} />
	{/if}

	{@render children()}

	<!-- E.g. when the record changed meanwhile so that it can't be saved any more. -->
	<Field.FieldError errors={form.fields.issues()} />
	{#if outdated?.length}
		<div class="flex flex-wrap items-center gap-3">
			<Field.FieldError errors={outdated} />
			{#if reload}
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={reloading}
					onclick={async () => {
						reloading = true;
						await ran(reload);
						reloading = false;
					}}
				>
					{m.activity_changed_elsewhere_reload()}
				</Button>
			{/if}
		</div>
	{/if}
	<FormActions pending={form.pending} {submitLabel} {cancelHref} />
</form>
