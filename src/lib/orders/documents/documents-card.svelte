<script lang="ts">
	import { resolve } from "$app/paths";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import FileUpIcon from "@lucide/svelte/icons/file-up";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import { toast } from "svelte-sonner";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import DocumentRows from "#lib/components/document-rows.svelte";
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import DocumentField from "#lib/components/form/document-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import {
		addDocument,
		editDocument,
		deleteDocument,
		getOrderDocuments,
	} from "./documents.remote.ts";

	let { number, office = false }: { number: string; office?: boolean } = $props();

	const data = $derived(await getOrderDocuments(number));
	const form = $derived(addDocument.for(number));

	/** The document the edit dialog or the delete question is about. */
	let chosen = $state<(typeof data.documents)[number] | null>(null);
	const edit = $derived(editDocument.for(String(chosen?.id ?? "none")));
	let upload = $state(0);
	let editing = $state(false);
	let deleting = $state(false);

	// Live: a document added, renamed or deleted elsewhere (logged on the order).
	refreshOnRecordChange(
		() => ({ type: "order", id: data.orderId }),
		() => getOrderDocuments(number).refresh(),
	);
</script>

{#if office || data.documents.length}<Card.Root data-documents-card>
		<Card.Header>
			<Card.Title>{m.orders_documents()}</Card.Title>
			{#if office}<Card.Description>{m.orders_documents_hint()}</Card.Description>{/if}
		</Card.Header>
		<Card.Content class="flex flex-col gap-6">
			{#if data.documents.length}
				<DocumentRows
					documents={data.documents}
					href={(id) => resolve("/documents/order/[id]", { id: String(id) })}
				>
					{#snippet actions(document)}
						{#if office}
							<span class="text-xs text-muted-foreground"
								>{document.customerVisible
									? m.orders_share_document()
									: m.orders_private_document()}</span
							>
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
									<DropdownMenu.Item
										onclick={() => {
											chosen = document;
											editing = true;
										}}
									>
										<PencilIcon />{m.common_edit()}
									</DropdownMenu.Item>
									<DropdownMenu.Separator />
									<DropdownMenu.Item
										variant="destructive"
										onclick={() => {
											chosen = document;
											deleting = true;
										}}
									>
										<Trash2Icon />{m.common_delete()}
									</DropdownMenu.Item>
								</DropdownMenu.Content>
							</DropdownMenu.Root>{/if}
					{/snippet}
				</DocumentRows>
			{:else}
				<p class="text-sm text-muted-foreground">{m.equipment_documents_none()}</p>
			{/if}

			{#if office}<form
					{...form.enhance(async ({ element, submit }) => {
						if (!(await submitted(submit))) return;
						element.reset();
						upload++;
						toast.success(m.equipment_documents_added());
					})}
					enctype="multipart/form-data"
					class="flex flex-col gap-4 border-t pt-4"
					aria-label={m.equipment_documents_add()}
					data-add-document
				>
					<h3 class="text-sm font-medium">{m.equipment_documents_add()}</h3>
					<input {...form.fields.orderId.as("hidden", String(data.orderId))} />
					<Field.FieldGroup>
						<TextField
							field={form.fields.title}
							label={m.equipment_documents_field_title()}
							autocomplete="off"
						/>
						{#key upload}<CheckboxField
								field={form.fields.customerVisible}
								label={m.orders_share_document()}
							/>{/key}
						<DocumentField field={form.fields.file} />
					</Field.FieldGroup>
					<Field.FieldError errors={form.fields.issues()} />
					<div>
						<SubmitButton variant="outline" icon={FileUpIcon} pending={form.pending}>
							{m.equipment_documents_upload()}
						</SubmitButton>
					</div>
				</form>{/if}
		</Card.Content>
	</Card.Root>{/if}

{#if office}
	<FormDialog
		form={edit}
		title={m.equipment_documents_edit_title()}
		hidden={{ id: chosen ? String(chosen.id) : undefined }}
		done={m.equipment_documents_saved()}
		bind:open={editing}
	>
		<Field.FieldGroup>
			<TextField
				field={edit.fields.title}
				label={m.equipment_documents_field_title()}
				value={chosen?.title}
			/>
			<CheckboxField
				field={edit.fields.customerVisible}
				label={m.orders_share_document()}
				checked={chosen?.customerVisible}
			/>
		</Field.FieldGroup>
	</FormDialog>

	<ConfirmDialog
		bind:open={deleting}
		form={deleteDocument}
		hidden={{ id: chosen ? String(chosen.id) : undefined }}
		title={m.equipment_documents_delete_title({ title: chosen?.title ?? "" })}
		description={m.equipment_documents_delete_description()}
		confirmLabel={m.common_delete()}
		confirmIcon={Trash2Icon}
		destructive
		done={m.equipment_documents_deleted()}
	/>
{/if}
