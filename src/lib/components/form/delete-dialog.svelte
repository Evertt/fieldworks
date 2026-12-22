<!--
	@component
	A delete button that asks for confirmation, then submits `form` (a remote form taking the record's
	`id`): `ConfirmDialog` with a destructive button for its trigger. If the server refuses with
	`invalid("…")`, the reason is shown in the dialog.

	With `undoable` the deletion can be undone: the form answers where to go with an offer
	(`UndoableDeletion`), and the dialog goes there with a toast that offers Undo.

	The submission doesn't refresh the page's queries (which SvelteKit does by default): `form` says
	what changes itself, refreshing it on the server or redirecting to a page that loads afresh (the
	list), and the record's own queries would only answer that it's gone. Asked again while the page
	is left, they failed in the parts that show their errors, the modules' slots.
-->
<script lang="ts">
	import type { RemoteForm, RemoteQueryUpdate } from "$app/server";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import type { UndoableDeletion } from "#lib/activity/undo.ts";
	import { toastChange } from "#lib/components/undo/undo-toast.ts";

	import ConfirmDialog from "./confirm-dialog.svelte";

	type IdForm<Result> = Omit<RemoteForm<{ id: string }, Result>, "for">;

	let {
		id,
		title,
		description,
		label = m.common_delete(),
		...deletion
	}: {
		id: string;
		title: string;
		description: string;
		label?: string;
	} & (
		| { form: IdForm<unknown>; undoable?: never }
		| {
				form: IdForm<UndoableDeletion>;
				undoable: {
					/** The toast once it's deleted, e.g. "ORD-2026-00012 deleted". */
					done: string;
					/** What undoing it refreshes besides the record: the list the page goes to. */
					updates: () => RemoteQueryUpdate[];
				};
		  }
	) = $props();

	function offerUndo(result: unknown) {
		if (!deletion.undoable) return;
		const { done, updates } = deletion.undoable;
		toastChange(done, (result as UndoableDeletion).undo, { updates });
	}
</script>

<ConfirmDialog
	form={deletion.form}
	hidden={{ id }}
	updates={() => []}
	{title}
	{description}
	confirmLabel={label}
	destructive
	ondone={offerUndo}
	leave={(result) => (deletion.undoable ? (result as UndoableDeletion).location : undefined)}
>
	{#snippet trigger(props)}
		<Button {...props} variant="destructive">
			<Trash2Icon data-icon="inline-start" />
			{label}
		</Button>
	{/snippet}
</ConfirmDialog>
