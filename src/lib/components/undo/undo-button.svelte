<!--
	@component
	The Undo button of a change's toast (`undo-toast.ts`), as svelte-sonner draws its action button
	(`data-button`), with a ring that runs down until the change can't be undone any more
	(`until`, `UndoRing`).
-->
<script lang="ts">
	import UndoRing from "./undo-ring.svelte";

	let {
		until,
		seconds,
		onundo,
	}: {
		/** When the window ends (epoch ms). */
		until: number;
		/** How long the window is. */
		seconds: number;
		onundo: () => void;
	} = $props();
</script>

<button type="button" data-button="" class="gap-1.5" onclick={onundo}>
	<UndoRing {until} {seconds} />
	{m.common_undo()}
</button>
