<!--
	@component
	The explanation of a term, in its card (`term.svelte`): what it is, and links to the wiki pages,
	the code and the tables behind it. A term in the text replaces the card's content, and Back
	returns to the one before.
-->
<script lang="ts">
	import { getLocale } from "#lib/paraglide/runtime.js";

	import { pageBySlug, pageHref, pageText } from "../pages.ts";
	import { termParts } from "../term-parts.ts";
	import { type TermId, terms } from "../terms.ts";
	import { githubUrl } from "./github.ts";

	let { id }: { id: TermId } = $props();

	/** The terms opened from this card, the last one shown. */
	let trail = $state<TermId[]>([]);
	const shown = $derived(terms[trail.at(-1) ?? id]);
	const pages = $derived(
		(shown.pages ?? []).flatMap((slug) => {
			const page = pageBySlug(slug);
			return page ? [{ slug, title: pageText(page, getLocale()).title }] : [];
		}),
	);

	const link =
		"text-primary underline-offset-4 hover:underline focus-visible:underline outline-none";
</script>

<div class="space-y-2" aria-live="polite" data-testid="explanation">
	<div class="flex items-start justify-between gap-2">
		<p class="text-base font-semibold">{shown.title()}</p>
		{#if trail.length}
			<Button variant="ghost" size="sm" class="-my-1 shrink-0" onclick={() => trail.pop()}>
				{m.common_back()}
			</Button>
		{/if}
	</div>
	{#each shown.text().split("\n\n") as paragraph, index (index)}
		<p class="leading-relaxed">
			{#each termParts(paragraph) as part, at (at)}{#if part.term}{const next = $derived(
						part.term,
					)}<Button
						variant="link"
						class="inline h-auto p-0 text-left text-sm font-normal whitespace-normal text-foreground underline decoration-dotted underline-offset-3 hover:decoration-solid"
						onclick={() => trail.push(next)}>{part.text}</Button
					>{:else}{part.text}{/if}{/each}
		</p>
	{/each}
	{#if pages.length || shown.source || shown.tables}
		<dl class="space-y-1 border-t pt-2 text-xs text-muted-foreground">
			{#if pages.length}
				<div>
					<dt class="inline">{m.wiki_term_in_wiki()}:</dt>
					<dd class="inline">
						{#each pages as page, index (page.slug)}{index ? ", " : ""}<a
								href={pageHref(page.slug)}
								class={link}>{page.title}</a
							>{/each}
					</dd>
				</div>
			{/if}
			{#if shown.tables}
				<div>
					<dt class="inline">{m.wiki_term_tables()}:</dt>
					<dd class="inline">
						{#each shown.tables as table, index (table)}{index ? ", " : ""}<a
								href="{pageHref('internals/data-model')}?table={table}"
								class="font-mono {link}">{table}</a
							>{/each}
					</dd>
				</div>
			{/if}
			{#if shown.source}
				<div>
					<dt class="inline">{m.wiki_term_in_code()}:</dt>
					<dd class="inline">
						<a
							href={githubUrl(shown.source)}
							target="_blank"
							rel="noopener noreferrer"
							class="font-mono wrap-anywhere {link}">{shown.source}</a
						>
					</dd>
				</div>
			{/if}
		</dl>
	{/if}
</div>
