<!--
	@component
	A module's button in the "Add" row of a record's page (`slots/<domain>.detail.add/`): adds the
	first of what its card isn't there for yet. It shows while there's nothing (`empty`), and opens
	the dialog (`children`, bound to the `open` it's given). The dialog stays when the button goes,
	to close as any other once the first is saved.

	It reads the query the module's card shows, and the card, on the page even while it renders
	nothing, keeps that up to date. A dialog needs JavaScript, so without it there's no button.
-->
<script lang="ts">
	import type { Component, Snippet } from "svelte";

	let {
		empty,
		label,
		icon: Icon,
		children,
	}: {
		/** Whether there's nothing yet, so this adds the first. */
		empty: boolean;
		label: string;
		icon: Component;
		/** The dialog: `bind:open={dialog.open}`. */
		children: Snippet<[{ open: boolean }]>;
	} = $props();

	const dialog = $state({ open: false });
</script>

{#if empty}
	<Button variant="outline" size="sm" class="noscript:hidden" onclick={() => (dialog.open = true)}>
		<Icon data-icon="inline-start" />
		{label}
	</Button>
{/if}
{@render children(dialog)}
