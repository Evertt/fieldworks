<script lang="ts">
	import type { ComponentProps } from "svelte";

	import DocumentsCard from "#lib/components/documents-card.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import type { DocumentInfo } from "#lib/documents.ts";

	type Listed = DocumentInfo & { place: string };
	type Office = NonNullable<ComponentProps<typeof DocumentsCard>["office"]>;

	let { documents, office }: { documents: Listed[]; office?: Office } = $props();
</script>

<DocumentsCard {documents} href={(id) => `/documents/test/${id}`} {office}>
	{#snippet beside(document)}<span>At {document.place}</span>{/snippet}
	{#snippet fields(form, document)}
		<TextField field={(form as never)["place"]} label="Place" value={document?.place} />
	{/snippet}
</DocumentsCard>
