<!--
	@component
	A search over everything, in a header (the office's, the wiki's): a button (and `/`, Ctrl+K or
	⌘K) that opens a search box over the page, with what it finds under it as links
	(`Command.LinkItem`, `children`). `bind:text` is what's typed. Choosing a link closes it.
	Like every dialog it has a history entry of its own, so going back closes it, and it doesn't
	open over another one. Links in an element with `data-stale` are an earlier search's: they can be
	clicked, but Enter, typed for what's in the box now, doesn't open them.
-->
<script lang="ts">
	import SearchIcon from "@lucide/svelte/icons/search";
	import type { Snippet } from "svelte";

	import { dialogHistory } from "./form/dialogs.svelte.ts";
	import { typing } from "./typing.ts";

	let {
		open = $bindable(false),
		text = $bindable(""),
		label,
		description,
		placeholder,
		compact = false,
		children,
	}: {
		open?: boolean;
		text?: string;
		/** What the search is, for the button and a screen reader. */
		label: string;
		description: string;
		placeholder: string;
		/** Only its icon, as the header made for a phone has its buttons. */
		compact?: boolean;
		/** What it found. */
		children: Snippet;
	} = $props();

	const id = $props.id();
	const dialog = dialogHistory(id, () => undefined, {
		get: () => open,
		set: (value) => (open = value),
	});
	let list = $state<HTMLElement | null>(null);

	function onkeydown(event: KeyboardEvent) {
		if (event.repeat || event.defaultPrevented || event.isComposing || event.altKey) return;
		const shortcut =
			event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.shiftKey;
		if (!shortcut && (event.key !== "/" || open || typing(event.target))) return;
		// Over another dialog it would leave the page, and what's typed there, behind.
		if (!open && document.querySelector('[aria-modal="true"]')) return;
		event.preventDefault();
		open = !open;
	}

	/** Leaves for the chosen link, in place of the dialog's history entry; not for one opened in a new tab. */
	async function choose(event: MouseEvent) {
		const link = (event.target as Element).closest("a");
		if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		await dialog().leave(link.href);
		text = "";
	}

	function onenter(event: KeyboardEvent) {
		if (event.key === "Enter" && list?.querySelector("[data-stale] [data-selected]")) {
			event.preventDefault();
			event.stopPropagation();
		}
	}
</script>

<svelte:window {onkeydown} />

{#if compact}
	<Button
		variant="ghost"
		size="icon-sm"
		aria-label={label}
		aria-keyshortcuts="Control+K Meta+K /"
		onclick={() => (open = true)}
	>
		<SearchIcon />
	</Button>
{:else}
	{@render box()}
{/if}

{#snippet box()}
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
{/snippet}

<Command.Dialog
	bind:open={() => dialog().open, (value) => (dialog().open = value)}
	shouldFilter={false}
	vimBindings={false}
	title={label}
	{description}
>
	<Command.Input bind:value={text} {placeholder} aria-label={label} onkeydown={onenter} />
	<Command.List
		bind:ref={list}
		aria-label={label}
		class="max-h-[min(30rem,60dvh)]"
		onclick={choose}
	>
		<Command.Viewport>
			{@render children()}
		</Command.Viewport>
	</Command.List>
</Command.Dialog>
