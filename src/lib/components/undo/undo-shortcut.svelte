<!--
	@component
	Ctrl/Cmd+Z undoes the newest change that can still be undone (`undoNewest()`), also once its
	toast was closed, unless focus is in a field the user types in, which keeps its own undo. In the
	office shell; the wiki's playground has its own changes to undo (`undo`).
-->
<script lang="ts">
	import { undoNewest } from "./undo-toast.ts";

	let {
		undo = undoNewest,
	}: {
		/** Undoes the newest change that can still be undone; whether there was one. */
		undo?: () => boolean;
	} = $props();

	/** The inputs one doesn't type in, e.g. a selected row's checkbox. */
	const untyped = new Set([
		"button",
		"checkbox",
		"color",
		"file",
		"image",
		"radio",
		"range",
		"reset",
		"submit",
	]);

	/** Whether `target` is a field the user types in. */
	function typing(target: EventTarget | null) {
		if (!(target instanceof HTMLElement)) return false;
		if (target instanceof HTMLInputElement) return !untyped.has(target.type);
		return target.isContentEditable || target.closest("textarea, select") !== null;
	}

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
