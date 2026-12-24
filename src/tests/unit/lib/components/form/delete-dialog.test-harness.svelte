<!--
	@component
	A `<DeleteDialog>` with a trigger of its own, as a record page's menu has, for
	`delete-dialog.svelte.spec.ts`.
-->
<script lang="ts">
	import type { ComponentProps } from "svelte";

	import DeleteDialog from "#lib/components/form/delete-dialog.svelte";

	let props: ComponentProps<typeof DeleteDialog> = $props();
</script>

<DeleteDialog {...props}>
	{#snippet trigger({ ask, pending })}
		<Button onclick={ask} disabled={pending}>Ask</Button>
	{/snippet}
</DeleteDialog>
