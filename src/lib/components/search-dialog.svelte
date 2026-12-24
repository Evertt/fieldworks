<!--
	@component
	A search over everything, in a header (the office's, the wiki's): a button (and `/`, Ctrl+K or
	⌘K) that opens a search box over the page, with what it finds under it as links
	(`Command.LinkItem`, `children`). `bind:text` is what's typed, and `chosen()`, which the children
	get, closes it after a choice.
-->
<script lang="ts">
	import SearchIcon from "@lucide/svelte/icons/search";
	import type { Snippet } from "svelte";

	let {
		open = $bindable(false),
		text = $bindable(""),
		label,
		description,
		placeholder,
		children,
	}: {
		open?: boolean;
		text?: string;
		/** What the search is, for the button and a screen reader. */
		label: string;
		description: string;
		placeholder: string;
		/** What it found. */
		children: Snippet<[chosen: () => void]>;
	} = $props();

	/** Whether the key was typed into a field, where `/` is just a slash. */
	const typing = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		(target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

	function onkeydown(event: KeyboardEvent) {
		const shortcut = event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
		if (shortcut || (event.key === "/" && !open && !typing(event.target))) {
			event.preventDefault();
			open = !open;
		}
	}

	function chosen() {
		open = false;
		text = "";
	}
</script>

<svelte:window {onkeydown} />

<Button
	variant="outline"
	size="sm"
	class="w-9 justify-start px-0 text-muted-foreground sm:w-56 sm:px-3"
	aria-label={label}
	aria-keyshortcuts="Control+K Meta+K /"
	onclick={() => (open = true)}
>
	<SearchIcon class="mx-auto sm:mx-0" />
	<span class="hidden truncate sm:inline">{placeholder}</span>
	<kbd
		class="pointer-events-none ml-auto hidden rounded border bg-muted px-1.5 font-mono text-[10px] font-medium sm:inline"
	>
		/
	</kbd>
</Button>

<Command.Dialog bind:open shouldFilter={false} title={label} {description}>
	<Command.Input bind:value={text} {placeholder} aria-label={label} />
	<Command.List class="max-h-[min(30rem,60dvh)]">
		{@render children(chosen)}
	</Command.List>
</Command.Dialog>
