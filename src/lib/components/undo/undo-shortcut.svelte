<!--
	@component
	Ctrl/Cmd+Z undoes the newest change that can still be undone (`undoNewest()`), also once its
	toast was closed, unless focus is in a field the user types in, which keeps its own undo. In the
	office shell; the wiki's playground has its own changes to undo (`undo`).
-->
<script lang="ts">
	import { typing } from "../typing.ts";
	import { undoNewest } from "./undo-toast.ts";

	let {
		undo = undoNewest,
	}: {
		/** Undoes the newest change that can still be undone; whether there was one. */
		undo?: () => boolean;
	} = $props();

	function onkeydown(event: KeyboardEvent) {
		const undoKey =
			event.key.toLowerCase() === "z" &&
			(event.metaKey || event.ctrlKey) &&
			!event.shiftKey &&
			!event.altKey;
		// Held down, it would undo one change after another.
		if (!undoKey || event.repeat || event.defaultPrevented || typing(event.target)) return;
		if (undo()) event.preventDefault();
	}
</script>

<svelte:window {onkeydown} />
