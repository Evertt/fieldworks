<!--
	@component
	The component dialog's article: one of the tenant's materials, or none. Its options come from the
	server as you type (`findArticles`, the first matches by SKU), so a tenant with any number of
	materials finds each one; the chosen one is the form field's value, in a hidden input.
-->
<script lang="ts">
	import type { RemoteFormField } from "$app/server";
	import { untrack } from "svelte";

	import ComboboxOption from "#lib/components/form/combobox-option.svelte";
	import Combobox from "#lib/components/form/combobox.svelte";
	import FormField from "#lib/components/form/form-field.svelte";
	import { SearchWhileOpen } from "#lib/hooks/search-while-open.svelte.ts";
	import { cn } from "#lib/utils.ts";

	import type { Article } from "../api/extensions.ts";
	import { findArticles } from "../components.remote.ts";

	type Articles = Awaited<ReturnType<typeof findArticles>>;
	/** An article as a search finds it: with the points its shop product fixes. */
	type Found = Articles["articles"][number];

	let {
		field,
		label,
		description,
		article,
		onchoose,
	}: {
		field: RemoteFormField<string>;
		label: string;
		description?: string;
		/** The article to start from, e.g. the component's being changed. */
		article: Article | null;
		/** After an article was chosen (none: `null`). */
		onchoose?: (article: Found | null) => void;
	} = $props();

	// Starts from `article`, then follows the choices: the dialog is made again for another component.
	let chosen = $state.raw<Article | null>(untrack(() => article));
	const search = new SearchWhileOpen(findArticles);

	const name = (each: Article) => `${each.sku} · ${each.name}`;

	function choose(next: Found | null) {
		chosen = next;
		search.open = false;
		search.clear();
		onchoose?.(next);
	}
</script>

<FormField {label} issues={field.issues()} {description}>
	{#snippet children({ id })}
		<Combobox
			{field}
			{id}
			value={chosen ? String(chosen.id) : ""}
			chosen={chosen ? name(chosen) : undefined}
			placeholder={m.condition_component_article_none()}
			search={m.condition_component_article_search()}
			busy={search.searching}
			bind:open={search.open}
			bind:text={search.text}
		>
			<Command.Group class={cn(search.searching && "opacity-60 transition-opacity")}>
				{#if !search.text.trim()}
					<ComboboxOption
						value="none"
						label={m.condition_component_article_none()}
						chosen={!chosen}
						onchoose={() => choose(null)}
					/>
				{/if}
				{#each search.found?.articles ?? [] as each (each.id)}
					<ComboboxOption
						value={String(each.id)}
						label={name(each)}
						chosen={chosen?.id === each.id}
						onchoose={() => choose(each)}
					/>
				{/each}
			</Command.Group>
			{#if !search.found?.articles.length}
				<p class="py-6 text-center text-sm text-muted-foreground" role="status">
					{search.failed
						? m.common_search_failed()
						: search.searching || !search.found
							? m.common_table_filter_searching()
							: m.common_table_filter_no_results()}
				</p>
			{:else if search.found.more}
				<p class="px-2 py-1.5 text-xs text-muted-foreground">{m.common_table_filter_more()}</p>
			{/if}
		</Combobox>
	{/snippet}
</FormField>
