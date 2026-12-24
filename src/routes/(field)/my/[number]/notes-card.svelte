<!--
	@component
	The notes on a job, and a form to add one while the job is open (`canAdd`).
-->
<script lang="ts">
	import { toast } from "svelte-sonner";

	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { ran, submitted } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatNumber } from "#lib/i18n/index.ts";
	import { NotesList } from "#lib/orders/components.ts";

	import { enqueue } from "../../note-outbox.ts";
	import { addNote, type getMyOrder } from "../portal.remote.ts";

	type Note = Awaited<ReturnType<typeof getMyOrder>>["notes"][number];

	let saving = $state(false);
	let {
		owner,
		number,
		orderId,
		notes,
		canAdd,
	}: { owner: string | null; number: string; orderId: number; notes: Note[]; canAdd: boolean } =
		$props();
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.portal_notes()}</Card.Title>
	</Card.Header>
	<Card.Content>
		<NotesList {notes} empty={m.portal_no_notes()} footer={canAdd ? addForm : undefined} />
	</Card.Content>
</Card.Root>

{#snippet addForm()}
	<form
		{...addNote.enhance(async ({ element, submit }) => {
			if (saving) return;
			if (await submitted(submit)) {
				element.reset();
				toast.success(m.portal_note_added());
			}
		})}
		class="flex flex-col gap-2"
	>
		<input {...addNote.fields.id.as("hidden", String(orderId))} />
		<TextField
			field={addNote.fields.text}
			label={m.portal_note_label()}
			multiline
			placeholder={m.portal_note_placeholder()}
		/>
		<SubmitButton
			variant="outline"
			size="lg"
			class="h-12"
			disabled={saving}
			pending={addNote.pending}
		>
			{m.portal_add_note()}
		</SubmitButton>
		{#if __MOBILE_BACKEND__ && owner}
			<Button
				type="button"
				disabled={saving || !!addNote.pending}
				onclick={async (event) => {
					const form = event.currentTarget.closest("form");
					if (!owner || !form || saving) return;
					const text = String(new FormData(form).get("text") ?? "").trim();
					if (!text) {
						toast.error(m.portal_note_required());
						return;
					}
					if (text.length > 2000) {
						toast.error(m.portal_note_too_long({ max: formatNumber(2000) }));
						return;
					}
					saving = true;
					const saved = await ran(
						enqueue({ owner, id: String(orderId), number, text }),
						m.portal_queue_storage(),
					);
					if (saved && String(new FormData(form).get("text") ?? "").trim() === text) form.reset();
					saving = false;
				}}>{m.portal_queue_save()}</Button
			>
		{/if}
	</form>
{/snippet}
