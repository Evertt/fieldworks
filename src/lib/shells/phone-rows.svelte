<!--
	@component
	The parts of a record a phone page leads on to, in the mobile app: a row each with an icon, a name
	and what's in it at a glance (`value`: "2 h 15 min", "3").
-->
<script lang="ts">
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import type { Component } from "svelte";

	let {
		label,
		rows,
	}: {
		/** What the rows are of. */
		label: string;
		rows: readonly {
			id: string;
			label: string;
			href: string;
			icon: Component;
			value?: string;
		}[];
	} = $props();
</script>

<nav aria-label={label} data-phone-rows>
	<ul class="overflow-hidden rounded-xl bg-card">
		{#each rows as row (row.id)}
			<li data-phone-row={row.id}>
				<a href={row.href} class="flex min-h-14 items-center gap-4 px-4 active:bg-muted">
					<row.icon class="size-5.5 shrink-0 text-primary" aria-hidden="true" />
					<span class="min-w-0 flex-1 py-2 wrap-anywhere">{row.label}</span>
					{#if row.value}
						<span class="max-w-1/2 text-right wrap-anywhere text-muted-foreground tabular-nums"
							>{row.value}</span
						>
					{/if}
					<ChevronRightIcon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
</nav>
