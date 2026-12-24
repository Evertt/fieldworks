<!--
	@component
	A unit's documents on its page in the office: `<DocumentsCard>` with the list by kind
	(`DocumentList`), and a document's kind in its forms.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import DocumentsCard from "#lib/components/documents-card.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { labelOptions } from "#lib/i18n/index.ts";
	import { equipmentDocumentKinds } from "#lib/models.ts";

	import DocumentList from "./document-list.svelte";
	import {
		addDocument,
		deleteDocument,
		editDocument,
		getUnitDocuments,
	} from "./documents.remote.ts";

	let { serial }: { serial: string } = $props();

	const data = $derived(await getUnitDocuments(serial));
	const kinds = $derived(labelOptions("equipmentDocumentKind", equipmentDocumentKinds));

	// Live: a document added, renamed or deleted elsewhere (logged on the unit).
	refreshOnRecordChange(
		() => ({ type: "equipment", id: data.unitId }),
		() => getUnitDocuments(serial).refresh(),
	);
</script>

<DocumentsCard
	documents={data.documents}
	href={(id) => resolve("/documents/[id]", { id: String(id) })}
	office={{
		description: m.equipment_documents_description(),
		add: addDocument,
		parent: { unitId: String(data.unitId) },
		edit: editDocument,
		remove: deleteDocument,
		placeholder: m.equipment_documents_field_title_placeholder(),
		editDescription: m.equipment_documents_edit_description(),
	}}
>
	{#snippet rows(actions)}
		<DocumentList documents={data.documents} {actions} />
	{/snippet}
	{#snippet fields(form, document)}
		<SelectField
			field={form.kind}
			label={m.equipment_documents_field_kind()}
			options={kinds}
			value={document?.kind ?? "manual"}
		/>
	{/snippet}
</DocumentsCard>
