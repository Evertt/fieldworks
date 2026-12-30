<script lang="ts">
	import { provideVisitEdits, visitSuggestions } from "#lib/shells/engineer/visit-edits.svelte.ts";
	import WorkEditor from "#routes/(mobile)/(engineer)/my/[number]/work-editor.svelte";

	let {
		orderId = 17,
		text = null,
		revision = 0,
		assistance,
		onfollowup,
	}: {
		orderId?: number;
		text?: string | null;
		revision?: number;
		assistance?: { limit?: number; engineerId: number; pilot?: "full" | true };
		onfollowup: (draft: { description: string; unitId?: number }) => void;
	} = $props();

	const first = provideVisitEdits(
		() => {},
		() => {},
	);
	const edit = $derived(first());
	const suggestions = visitSuggestions();
</script>

{#key orderId}
	<WorkEditor
		editable
		order={{ id: orderId, customerId: 2 }}
		owner="crew"
		{text}
		{revision}
		{assistance}
		{onfollowup}
	/>
{/key}

{#if edit && !edit.canSave?.()}
	<button type="button" onclick={() => edit?.target()}>{edit?.label()}</button>
	<button type="button" onclick={() => edit?.discard()}>{m.portal_edit_discard()}</button>
{/if}

<p>{suggestions.used.length} material suggestions</p>
{#if suggestions.used.length && suggestions.findings(17).length}<p>Forms ready</p>{/if}
