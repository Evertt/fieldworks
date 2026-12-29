<script lang="ts">
	import { provideVisitEdits } from "#lib/portal/visit-edits.svelte.ts";
	import WorkEditor from "#routes/(field)/my/[number]/work-editor.svelte";

	let {
		assistance,
		onfollowup,
	}: {
		assistance?: { limit?: number; engineerId: number };
		onfollowup: () => void;
	} = $props();

	const first = provideVisitEdits(
		() => {},
		() => {},
	);
	const edit = $derived(first());
</script>

<WorkEditor
	editable
	order={{ id: 17, customerId: 2 }}
	owner="crew"
	text={null}
	revision={3}
	{assistance}
	{onfollowup}
/>

{#if edit && !edit.canSave?.()}
	<button type="button" onclick={() => edit?.target()}>{edit.label()}</button>
	<button type="button" onclick={() => edit?.discard()}>{m.portal_edit_discard()}</button>
{/if}
