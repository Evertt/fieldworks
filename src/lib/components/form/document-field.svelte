<script lang="ts">
	import type { RemoteFormField } from "$app/server";

	import { documentAccept, MAX_DOCUMENT_BYTES } from "#lib/documents.ts";
	import { formatFileSize } from "#lib/i18n/index.ts";

	import FormField from "./form-field.svelte";
	let { field }: { field: RemoteFormField<File> } = $props();
</script>

<FormField
	label={m.equipment_documents_field_file()}
	issues={field.issues()}
	description={m.equipment_documents_field_file_description({
		size: formatFileSize(MAX_DOCUMENT_BYTES),
	})}
>
	{#snippet children({ id })}
		<!-- The browser's own file input, which works without JavaScript. -->
		<input
			{...field.as("file")}
			{id}
			accept={documentAccept}
			class="text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium"
		/>
	{/snippet}
</FormField>
