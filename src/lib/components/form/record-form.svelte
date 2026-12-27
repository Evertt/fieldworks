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

	What's typed and not saved yet comes back with the page (`formSnapshot`, as `snapshot`), with the
	version it was typed on; a part that keeps rows of its own adds them with `partSnapshot()`. Once
	the server accepted it (and redirected to the record), it toasts `done`; if submitting failed,
	`submitted()` toasts why. `preflight` checks the input in the browser before submitting.
-->
<script lang="ts" generics="Form extends RecordFormLike">
	import { type Snippet, untrack } from "svelte";
	import { toast } from "svelte-sonner";

	import { isFirstPage, useReload } from "./edited-record.svelte.ts";
	import FormActions from "./form-actions.svelte";
	import { type ContinueForm, formSnapshot } from "./form-snapshot.ts";
	import { recheck } from "./recheck.svelte.ts";
	import type { EditedRecord, RecordFormLike } from "./record-form.ts";
	import { submitted } from "./submitted.ts";

	let {
		form,
		record,
		snapshot,
		continuation,
		submitLabel,
		done,
		onaccepted,
		onfailed,
		cancelHref,
		preflight,
		multipart = false,
		steps = false,
		actions,
		children,
	}: {
		form: Form;
		/** The record it edits; none for a new one. */
		record?: EditedRecord<Form>;
		/** The form's name on the page, which keeps what's typed with the page's history entry. */
		snapshot: string;
		continuation?: ContinueForm;
		submitLabel: string;
		/** The toast once the server accepted it, e.g. "Customer saved". */
		done: string;
		/** Acknowledged creates may open their result separately from submitting. */
		onaccepted?: () => Promise<void>;
		onfailed?: () => void;
		cancelHref: string;
		/** A schema the browser checks the input with before submitting. */
		preflight?: Parameters<Form["preflight"]>[0];
		/** Whether it sends files along. */
		multipart?: boolean;
		/**
		 * Whether it shows a part of its fields at a time: the browser's own check then can't point at
		 * a wrong one that's hidden and would send nothing without saying why, so the server's does.
		 */
		steps?: boolean;
		/**
		 * The bar at its foot, in place of Cancel and the submit button, e.g. of a form in steps. It
		 * ends with a `<SubmitButton>` too, and gets how many fields were refused.
		 */
		actions?: Snippet<[{ problems: number }]>;
		/** The fields, in `FormSection`s. */
		children: Snippet;
	} = $props();

	/** What the form was filled from, for a form that checks it. */
	let filled = $state.raw(
		untrack(() =>
			record && "version" in record && form.fields.version
				? { id: record.id, version: record.version as number }
				: undefined,
		),
	);
	const edited = $derived(filled ?? record);

	// Registered once, with the page's history entry: the name doesn't change.
	const draftSent = formSnapshot(
		untrack(() => snapshot),
		() => form,
		{
			get current() {
				return filled;
			},
			set current(from) {
				filled = from;
			},
		},
		untrack(() => continuation),
	);

	const reload = useReload();
	// A remote form keeps its issues once the page is left or its form started afresh, so only
	// those of a submission from this one count (or from the page the server answered with).
	let sent = $state(isFirstPage());
	const answered = $derived(sent && !form.pending);
	const outdated = $derived(answered ? form.fields.version?.issues() : undefined);

	const checked = $derived(preflight ? form.preflight(preflight) : form);

	/** What the form sends about the record itself, which is no field to correct. */
	const ofRecord = ["id", "version"];
	// How many fields were refused, for the bar at the foot.
	const problems = $derived.by(() => {
		if (!answered) return 0;
		const paths = (form.fields.allIssues() ?? []).map(({ path }) => path.join("."));
		return new Set(paths.filter((path) => path && !ofRecord.includes(path))).size;
	});
</script>

<form
	{@attach preflight ? recheck(checked) : undefined}
	{...checked.enhance(async ({ submit }) => {
		// On success the server redirects to the record; otherwise the fields show what's wrong.
		if (reload) reload.saving = true;
		const answeredDraft = draftSent();
		const accepted = await submitted(submit);
		answeredDraft(accepted);
		if (reload) reload.saving = false;
		if (!accepted) {
			if (!form.fields.allIssues()?.length) onfailed?.();
			return;
		}
		toast.success(done);
		await onaccepted?.();
	})}
	onsubmitcapture={() => (sent = true)}
	inert={reload?.loading}
	novalidate={steps}
	enctype={multipart ? "multipart/form-data" : undefined}
	class={["flex flex-col gap-6", actions && "flex-1"]}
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
					disabled={reload.loading || reload.saving}
					onclick={() => reload.run()}
				>
					{m.activity_changed_elsewhere_reload()}
				</Button>
			{/if}
		</div>
	{/if}
	{#if actions}
		{@render actions({ problems })}
	{:else}
		<FormActions pending={form.pending} {submitLabel} {cancelHref} {problems} />
	{/if}
</form>
