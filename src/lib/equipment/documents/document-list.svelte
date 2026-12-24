<!--
	@component
	A unit's documents as every shell lists them, phone first: grouped by kind (manuals first), each a
	row as wide as the list that opens it (`/documents/<id>`, served to whoever may read the unit): a
	PDF or an image in a new tab, a Word or Excel file saved by its name. Its format, size and when it
	was added under its title; `actions` adds the office's buttons beside it.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import type { Snippet } from "svelte";

	import DocumentRows from "#lib/components/document-rows.svelte";
	import { label } from "#lib/i18n/index.ts";
	import { equipmentDocumentKinds } from "#lib/models.ts";

	import type { UnitDocument } from "./documents.ts";

	let {
		documents,
		actions,
		size = "default",
	}: {
		documents: readonly UnitDocument[];
		/** The buttons beside a document, e.g. the office's edit and delete. */
		actions?: Snippet<[UnitDocument]>;
		/** `lg` for the engineer portal's larger rows on a phone. */
		size?: "default" | "lg";
	} = $props();

	const groups = $derived(
		equipmentDocumentKinds
			.map((kind) => ({ kind, documents: documents.filter((document) => document.kind === kind) }))
			.filter((group) => group.documents.length),
	);
</script>

<div class="flex flex-col gap-4" data-documents>
	{#each groups as group (group.kind)}
		<section class="flex flex-col gap-1" aria-label={label("equipmentDocumentKind", group.kind)}>
			<h3 class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
				{label("equipmentDocumentKind", group.kind)}
			</h3>
			<DocumentRows
				documents={group.documents}
				{actions}
				{size}
				href={(id) => resolve("/documents/[id]", { id: String(id) })}
			/>
		</section>
	{/each}
</div>
