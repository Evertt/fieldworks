<!--
	@component
	The notes on a job, and a form to add one while the job is open (`canAdd`).
-->
<script lang="ts">
	import { toast } from "svelte-sonner";

	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatNumber } from "#lib/i18n/index.ts";
	import { NotesList } from "#lib/orders/components.ts";
	import { visitForm } from "#lib/shells/engineer/visit-edits.svelte.ts";

	import { enqueue } from "../../note-outbox.ts";
	import { addNote, type getMyOrder } from "../engineer.remote.ts";

	type Note = Awaited<ReturnType<typeof getMyOrder>>["notes"][number];

	// Kit qualifies the input's name. Take the value from the field, and only clear
	// that exact edit once the server or the device has acknowledged it.
	function noteDraft(form: HTMLFormElement) {
		const value = addNote.fields.text.value();
		return {
			text: value?.trim(),
			clear() {
				if (form.isConnected && addNote.fields.text.value() === value) form.reset();
			},
		};
	}

	let saving = $state(false);
	const edit = visitForm({
		part: "notes",
		label: () => m.portal_notes(),
		pending: () => saving || addNote.pending,
		dirty: () => !!addNote.fields.text.value()?.trim(),
		discard: () => addNote.fields.text.set(""),
	});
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
		{@attach edit.register}
		{...addNote.enhance(async ({ element, submit }) => {
			if (saving) return;
			const draft = noteDraft(element);
			if (await edit.save(submit)) {
				draft.clear();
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
				class="h-auto min-h-12 whitespace-normal"
				disabled={saving || !!addNote.pending}
				onclick={async (event) => {
					const form = event.currentTarget.closest("form");
					if (!owner || !form || saving) return;
					const draft = noteDraft(form);
					const text = draft.text;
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
					if (saved) draft.clear();
					saving = false;
				}}>{m.portal_queue_save()}</Button
			>
		{/if}
	</form>
{/snippet}
