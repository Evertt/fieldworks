<!--
	@component
	A list of pages to go to in a phone shell, under a heading: the customer's and the planner's More
	tabs. Each row has the page's icon and name, and `badge` for what it shows beside them.
-->
<script lang="ts">
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import type { Component, Snippet } from "svelte";

	interface Entry {
		id: string;
		label: string;
		href: string;
		icon: Component;
	}

	let {
		title,
		entries,
		badge,
	}: { title: string; entries: readonly Entry[]; badge?: Snippet<[Entry]> } = $props();
</script>

<nav class="flex flex-col gap-2" aria-label={title}>
	<h2 class="section-label px-1">{title}</h2>
	<ul class="divide-y overflow-hidden rounded-xl border bg-card">
		{#each entries as entry (entry.id)}
			<li>
				<a
					href={entry.href}
					class="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60 active:bg-muted"
					data-more-page={entry.id}
				>
					<span
						class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
					>
						<entry.icon class="size-5" aria-hidden="true" />
					</span>
					<span class="min-w-0 flex-1 truncate text-[0.9375rem] font-medium">{entry.label}</span>
					{@render badge?.(entry)}
					<ChevronRightIcon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
</nav>
