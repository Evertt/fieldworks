<!--
	@component
	A delete button for `form` (a remote form taking the record's `id`), which asks for confirmation
	first: `ConfirmDialog` with a destructive button for its trigger. If the server refuses with
	`invalid("…")`, the reason is shown in the dialog.

	With `undoable` the form answers where to go with an offer (`UndoableDeletion`). Without a
	title the button skips confirmation and toasts a refusal. With a title it confirms first and
	shows refusals in the dialog.

	Refresh just the destination list: it can still be cached with the record in it, and
	the record's own queries would only answer that it's gone. Asked again while the page
	is left, they failed in the parts that show their errors, the modules' slots.

	With a `trigger` something else than its button asks for the deletion, e.g. an item of a menu
	that closes: it's given `ask()` and whether the deletion is `pending`.
-->
<script lang="ts">
	import { goto } from "$app/navigation";
	import type { RemoteForm, RemoteQueryUpdate } from "$app/server";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import type { Snippet } from "svelte";
	import { toast } from "svelte-sonner";

	import type { UndoableDeletion } from "#lib/activity/undo.ts";
	import { toastChange } from "#lib/components/undo/undo-toast.ts";

	import ConfirmDialog from "./confirm-dialog.svelte";
	import { submitted } from "./submitted.ts";

	type IdForm<Result> = Omit<RemoteForm<{ id: string }, Result>, "for">;

	let {
		id,
		label = m.common_delete(),
		trigger: ownTrigger,
		...deletion
	}: {
		id: string;
		label?: string;
		/** In place of the button. */
		trigger?: Snippet<[{ ask: () => void; pending: boolean }]>;
	} & (
		| { form: IdForm<unknown>; title: string; description: string; undoable?: never }
		| {
				form: IdForm<UndoableDeletion>;
				title: string;
				description: string;
				undoable: { done: string };
				/** The delete form can refresh a module list that core Undo cannot. */
				updates?: () => RemoteQueryUpdate[];
		  }
		| {
				form: IdForm<UndoableDeletion>;
				title?: never;
				description?: never;
				undoable: {
					/** The toast once it's deleted, e.g. "ORD-2026-00012 deleted". */
					done: string;
					/** What undoing it refreshes besides the record: the list the page goes to. */
					updates: () => RemoteQueryUpdate[];
				};
		  }
	) = $props();

	/** Deleted, and on its way to the list: another press would only find it gone. */
	let leaving = $state(false);
	let asking = $state(false);
	let undoableForm = $state<HTMLFormElement>();

	async function leave(
		{ location, undo }: UndoableDeletion,
		{ done, ...options }: { done: string; updates: () => RemoteQueryUpdate[]; sentAt: number },
	) {
		leaving = true;
		toastChange(done, undo, options);
		try {
			await goto(location);
		} finally {
			leaving = false;
		}
	}
</script>

{#if deletion.undoable && deletion.title === undefined}
	{const { form, undoable } = $derived(deletion)}
	{const pending = $derived(!!form.pending || leaving)}
	<form
		{...form.enhance(async ({ submit }) => {
			const sentAt = Date.now();
			if (await submitted(() => submit().updates(...undoable.updates())))
				await leave(form.result!, { ...undoable, sentAt });
			else for (const { message } of form.fields.allIssues() ?? []) toast.error(message);
		})}
		class="contents"
		bind:this={undoableForm}
	>
		<input {...form.fields.id.as("hidden", id)} />
		<!-- Not a submit button: pressed before the page is hydrated it would delete without an Undo. -->
		{#if ownTrigger}
			{@render ownTrigger({ ask: () => undoableForm?.requestSubmit(), pending })}
		{:else}
			<Button
				variant="destructive"
				disabled={pending}
				onclick={() => undoableForm?.requestSubmit()}
			>
				{#if pending}
					<Spinner data-icon="inline-start" />
				{:else}
					<Trash2Icon data-icon="inline-start" />
				{/if}
				{label}
			</Button>
		{/if}
	</form>
{:else}
	{@render ownTrigger?.({ ask: () => (asking = true), pending: !!deletion.form.pending })}
	<ConfirmDialog
		bind:open={asking}
		trigger={ownTrigger ? undefined : button}
		form={deletion.form}
		hidden={{ id }}
		updates={() => ("updates" in deletion ? deletion.updates?.() : undefined) ?? []}
		title={deletion.title}
		undoable={() =>
			deletion.undoable && { done: deletion.undoable.done, undo: deletion.form.result!.undo }}
		leave={() => (deletion.undoable ? deletion.form.result!.location : undefined)}
		description={deletion.description}
		confirmLabel={label}
		destructive
	/>
{/if}

{#snippet button(props: Record<string, unknown>)}
	<Button {...props} variant="destructive">
		<Trash2Icon data-icon="inline-start" />
		{label}
	</Button>
{/snippet}
