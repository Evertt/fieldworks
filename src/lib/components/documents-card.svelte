<!--
	@component
	The documents of a record (`defineDocuments()`), the one card for every kind: its list, and with
	`office` a form that uploads one and a menu on each to edit or delete it (after asking). Without
	`office` it's the portals' card, which isn't there while the record has no documents.

	What a kind adds is the caller's: `fields` are its inputs besides the title, in both forms (of a
	new document, or of the `document` being edited), `beside` says something at a document, and `rows`
	lists them its own way (a unit's by kind), given the menu to put at each. The upload is a plain
	multipart form, so it works without JavaScript too. The caller's query stays live by itself
	(`refreshOnRecordChange()`).
-->
<script lang="ts" module>
	import type { RemoteFormField } from "$app/server";

	import type { DialogForm } from "./form/dialogs.svelte.ts";

	type Asked = "edit" | "delete";
	type EditForm = DialogForm & { fields: { title: RemoteFormField<string> } };
	type UploadForm = EditForm & { fields: { file: RemoteFormField<File> } };
	/** A remote form, by what `.for(id)` answers. */
	type Keyed<Form> = { for(id: string): Form };
</script>

<script lang="ts" generics="T extends DocumentInfo, Add extends UploadForm, Edit extends EditForm">
	import type { RemoteForm } from "$app/server";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import FileUpIcon from "@lucide/svelte/icons/file-up";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import type { Snippet } from "svelte";
	import { toast } from "svelte-sonner";
	import type { HTMLInputAttributes } from "svelte/elements";

	import type { DocumentInfo } from "#lib/documents.ts";

	import DocumentRows from "./document-rows.svelte";
	import ConfirmDialog from "./form/confirm-dialog.svelte";
	import type { HiddenInputs } from "./form/dialogs.svelte.ts";
	import DocumentField from "./form/document-field.svelte";
	import FormDialog from "./form/form-dialog.svelte";
	import SubmitButton from "./form/submit-button.svelte";
	import { submitted } from "./form/submitted.ts";
	import TextField from "./form/text-field.svelte";

	let {
		documents,
		title = m.equipment_documents_title(),
		href,
		office,
		fields,
		beside,
		rows,
	}: {
		documents: readonly T[];
		title?: string;
		/** Where the document `id` is served. */
		href: (id: number) => string;
		/** What the office changes them with. */
		office?: {
			/** Who reads them, under the card's title. */
			description: string;
			/** The form that uploads one: `addDocument`, which the card gives an instance of its own. */
			add: Keyed<Add>;
			/** The hidden input that says whose the new document is, e.g. `{ unitId }`. */
			parent: HiddenInputs<Add>;
			edit: Keyed<Edit>;
			remove: RemoteForm<{ id: string }, unknown>;
			/** An example of a title. */
			placeholder?: string;
			/** Under the edit dialog's title. */
			editDescription?: string;
		};
		fields?: Snippet<[Add["fields"] | Edit["fields"], T | undefined]>;
		beside?: Snippet<[T]>;
		rows?: Snippet<[Snippet<[T]> | undefined]>;
	} = $props();

	/**
	 * The document last chosen, and what is asked about it now (it stays while its dialog closes).
	 * `time` counts the choices: an edit form keeps what was typed under its key, so each choice has
	 * a key of its own, or a cancelled edit would come back.
	 */
	let chosen = $state.raw<{ document: T; asked: Asked | null; time: number }>();
	const editKey = $derived(chosen ? `${chosen.document.id}-${chosen.time}` : "none");

	// Each step a `$derived` of its own: a refresh of the page, which makes `office` anew, leaves the
	// forms' instances as they are.
	const [parentName, parentId] = $derived(
		Object.entries((office?.parent ?? {}) as Record<string, string>)[0] ?? [],
	);
	const addForm = $derived(office?.add);
	const editForm = $derived(office?.edit);
	const add = $derived(addForm?.for(parentId));
	const edit = $derived(editForm?.for(editKey));
	const chosenId = $derived(chosen && { id: String(chosen.document.id) });

	const ask = (document: T, asked: Asked) =>
		(chosen = { document, asked, time: (chosen?.time ?? 0) + 1 });

	/** Closes the dialog that asks `asked`, or opens it again (the browser's forward button). */
	function show(asked: Asked, open: boolean) {
		if (chosen && open !== (chosen.asked === asked))
			chosen = { ...chosen, asked: open ? asked : null };
	}

	/** How many were uploaded: the extra fields start afresh after each. */
	let uploads = $state(0);

	type Hidden = { as(type: "hidden", value: string): HTMLInputAttributes };
	const parentInput = $derived(
		add && (add.fields as unknown as Record<string, Hidden>)[parentName].as("hidden", parentId),
	);
</script>

{#snippet menu(document: T)}
	{@render beside?.(document)}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="ghost"
					size="icon-sm"
					aria-label={m.equipment_documents_edit({ title: document.title })}
					data-document-actions={document.id}
				>
					<EllipsisIcon />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="min-w-40">
			<DropdownMenu.Item onclick={() => ask(document, "edit")}>
				<PencilIcon />{m.common_edit()}
			</DropdownMenu.Item>
			<DropdownMenu.Separator />
			<DropdownMenu.Item variant="destructive" onclick={() => ask(document, "delete")}>
				<Trash2Icon />{m.common_delete()}
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

{#if office || documents.length}
	<Card.Root data-documents-card>
		<Card.Header>
			<Card.Title>{title}</Card.Title>
			{#if office}<Card.Description>{office.description}</Card.Description>{/if}
		</Card.Header>
		<Card.Content class="flex flex-col gap-6">
			{#if !documents.length}
				<p class="text-sm text-muted-foreground">{m.equipment_documents_none()}</p>
			{:else if rows}
				{@render rows(office && menu)}
			{:else}
				<DocumentRows {documents} {href} actions={office && menu} />
			{/if}

			{#if office && add}
				<form
					{...add.enhance(async ({ element, submit }) => {
						if (!(await submitted(submit))) return;
						element.reset();
						uploads++;
						toast.success(m.equipment_documents_added());
					})}
					enctype="multipart/form-data"
					class="flex flex-col gap-4 border-t pt-4"
					aria-label={m.equipment_documents_add()}
					data-add-document
				>
					<h3 class="text-sm font-medium">{m.equipment_documents_add()}</h3>
					<input {...parentInput} />
					<Field.FieldGroup>
						<TextField
							field={add.fields.title}
							label={m.equipment_documents_field_title()}
							placeholder={office.placeholder}
							autocomplete="off"
						/>
						{#key uploads}{@render fields?.(add.fields, undefined)}{/key}
						<DocumentField field={add.fields.file} />
					</Field.FieldGroup>
					<Field.FieldError errors={add.fields.issues()} />
					<div>
						<SubmitButton variant="outline" icon={FileUpIcon} pending={add.pending}>
							{m.equipment_documents_upload()}
						</SubmitButton>
					</div>
				</form>
			{/if}
		</Card.Content>
	</Card.Root>
{/if}

{#if office && edit}
	<FormDialog
		form={edit}
		title={m.equipment_documents_edit_title()}
		description={office.editDescription}
		hidden={chosenId as HiddenInputs<Edit> | undefined}
		done={m.equipment_documents_saved()}
		class="sm:max-w-lg"
		bind:open={() => chosen?.asked === "edit", (open) => show("edit", open)}
	>
		<Field.FieldGroup>
			<TextField
				field={edit.fields.title}
				label={m.equipment_documents_field_title()}
				value={chosen?.document.title}
				autocomplete="off"
			/>
			{@render fields?.(edit.fields, chosen?.document)}
		</Field.FieldGroup>
	</FormDialog>

	<ConfirmDialog
		bind:open={() => chosen?.asked === "delete", (open) => show("delete", open)}
		form={office.remove}
		hidden={chosenId}
		title={m.equipment_documents_delete_title({ title: chosen?.document.title ?? "" })}
		description={m.equipment_documents_delete_description()}
		confirmLabel={m.common_delete()}
		confirmIcon={Trash2Icon}
		destructive
		done={m.equipment_documents_deleted()}
	/>
{/if}
