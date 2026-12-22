<!--
	@component
	The ring of an Undo button (`undo-button.svelte`): it runs down until
	the change can't be undone any more (`until`), full when the change was made, gone when its
	window has passed. Decorative: the button says what it does.
-->
<script lang="ts">
	import { untrack } from "svelte";

	let {
		until,
		seconds,
	}: {
		/** When the window ends (epoch ms). */
		until: number;
		/** How long the window is. */
		seconds: number;
	} = $props();

	// How far the window is when the ring is drawn: it runs on from there.
	const left = untrack(() => Math.max(0, until - Date.now()));
	const gone = untrack(() => seconds * 1000 - left);
</script>

<svg viewBox="0 0 16 16" class="size-3.5 -rotate-90" aria-hidden="true">
	<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" opacity="0.3" />
	<circle
		cx="8"
		cy="8"
		r="6"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		pathLength="100"
		stroke-dasharray="100"
		class="ring"
		style:animation-duration="{seconds}s"
		style:animation-delay="-{gone}ms"
	/>
</svg>

<style>
	.ring {
		animation-name: run-down;
		animation-timing-function: linear;
		animation-fill-mode: forwards;
	}

	@keyframes run-down {
		from {
			stroke-dashoffset: 0;
		}
		to {
			stroke-dashoffset: 100;
		}
	}
</style>
