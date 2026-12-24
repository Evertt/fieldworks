<!--
	@component
	A location's documents (`<DocumentsCard>`): on its page in the office, where they're changed, and
	on the engineer's and the customer's, once it has any.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import DocumentsCard from "#lib/components/documents-card.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import {
		addDocument,
		deleteDocument,
		editDocument,
		getLocationDocuments,
	} from "./documents.remote.ts";

	let { locationId, office = false }: { locationId: number; office?: boolean } = $props();

	const data = $derived(await getLocationDocuments(String(locationId)));

	// Live: a document added, renamed or deleted elsewhere (logged on the location).
	refreshOnRecordChange(
		() => ({ type: "location", id: data.locationId }),
		() => getLocationDocuments(String(locationId)).refresh(),
	);
</script>

<DocumentsCard
	documents={data.documents}
	href={(id) => resolve("/documents/location/[id]", { id: String(id) })}
	office={office
		? {
				description: m.equipment_location_sharing(),
				add: addDocument,
				parent: { locationId: String(data.locationId) },
				edit: editDocument,
				remove: deleteDocument,
			}
		: undefined}
>
	{#snippet fields(form, document)}
		<TextField
			field={form.description}
			label={m.equipment_location_field_description()}
			value={document?.description}
			multiline
		/>
	{/snippet}
</DocumentsCard>
