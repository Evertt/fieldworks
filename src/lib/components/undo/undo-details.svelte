<!--
	@component
	What a change's toast says under its title (`undo-toast.ts`): its `lines` (why records were
	skipped, how many Undo covers), then what can't be undone (`final`): the first, and "and 3 more",
	which opens the list of all of them (`onopen` draws the toast again with `open`, as
	svelte-sonner only measures a toast when it's drawn).
-->
<script lang="ts">
	import { formatNumber } from "#lib/i18n/index.ts";

	let {
		lines,
		final,
		open,
		onopen,
	}: {
		lines: string[];
		/** Why each record that can't be undone can't, with its label. */
		final: string[];
		/** Whether all of `final` show, rather than the first. */
		open: boolean;
		onopen: () => void;
	} = $props();
</script>

{#each lines as line, i (i)}
	<p>{line}</p>
{/each}
{#if open}
	<!-- Focused in place of the button that opened it; it scrolls with the keyboard then. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<ul tabindex="0" class="max-h-40 overflow-y-auto" {@attach (list) => list.focus()}>
		{#each final as reason, i (i)}
			<li>{reason}</li>
		{/each}
	</ul>
{:else if final.length}
	<p>{final[0]}</p>
	{#if final.length > 1}
		<button type="button" class="cursor-pointer underline" onclick={onopen}>
			{m.common_bulk_more({ count: formatNumber(final.length - 1) })}
		</button>
	{/if}
{/if}
