<!--
	@component
	A toaster, the Undo shortcut and fields to focus, for `undo-toast.svelte.spec.ts`.
-->
<script lang="ts">
	import UndoShortcut from "#lib/components/undo/undo-shortcut.svelte";
</script>

<UndoShortcut />
<Toaster closeButton />
<input aria-label="Text" />
<textarea aria-label="Long text"></textarea>
<div aria-label="Rich text" role="textbox" tabindex="0" contenteditable="true"></div>
<input type="checkbox" aria-label="Tick" />
