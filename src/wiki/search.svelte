<!--
	@component
	The wiki's search, in its header: a button (and `/`, Ctrl+K or ⌘K) that opens a search box over
	the page. As the visitor types it lists the pages and headings holding every word
	(`searchPages()`, `search.ts`); choosing one opens its page, at the heading if it's one
	(`entryHref()`). It searches the titles and headings in the visitor's language (`searchIndex()`).
-->
<script lang="ts">
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import HashIcon from "@lucide/svelte/icons/hash";

	import SearchDialog from "#lib/components/search-dialog.svelte";

	import { entryHref, searchIndex, searchPages } from "./search.ts";

	let query = $state("");

	const index = searchIndex();
	const results = $derived(searchPages(query, index).slice(0, 20));
</script>

<SearchDialog
	bind:text={query}
	label={m.wiki_search()}
	description={m.wiki_search_description()}
	placeholder={m.wiki_search_placeholder()}
>
	{#snippet children(chosen)}
		{#if query.trim() && results.length === 0}
			<p class="py-6 text-center text-sm text-muted-foreground">
				{m.wiki_search_none({ query: query.trim() })}
			</p>
		{/if}
		{#each results as entry (entryHref(entry))}
			<Command.LinkItem href={entryHref(entry)} value={entryHref(entry)} onSelect={chosen}>
				{#if entry.heading}
					<HashIcon class="text-muted-foreground" />
					<span class="grid min-w-0">
						<span class="truncate">{entry.heading}</span>
						<span class="truncate text-xs text-muted-foreground">{entry.title}</span>
					</span>
				{:else}
					<FileTextIcon class="text-muted-foreground" />
					<span class="truncate">{entry.title}</span>
				{/if}
			</Command.LinkItem>
		{/each}
	{/snippet}
</SearchDialog>
