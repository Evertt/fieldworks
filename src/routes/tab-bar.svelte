<!--
	@component
	The tab bar at the foot of a phone shell, as a phone app's: the customer's, the engineer's and the
	planner's. Give it the shell's tabs, the one of the page shown marked `current`. It stays at the
	foot while the page scrolls, above a phone's home indicator (`--safe-area-bottom`). A `raised` tab
	(the customer's scanner, in the middle) stands out over the bar.
-->
<script lang="ts" module>
	import type { Component } from "svelte";

	export interface Tab {
		id: string;
		label: string;
		href: string;
		icon: Component;
		current: boolean;
		raised?: boolean;
	}
</script>

<script lang="ts">
	let { label, tabs }: { /** What the tabs are of. */ label: string; tabs: Tab[] } = $props();
</script>

<nav
	class="tab-bar sticky bottom-0 z-20 border-t bg-card/95 pb-(--safe-area-bottom) backdrop-blur print:hidden"
	aria-label={label}
	data-tab-bar
>
	<ul class="grid auto-cols-fr grid-flow-col">
		{#each tabs as tab (tab.id)}
			<li class="flex min-w-0">
				<a
					href={tab.href}
					aria-current={tab.current ? "page" : undefined}
					class={[
						"flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 pt-1.5 pb-1 text-[0.6875rem] leading-none font-medium outline-none focus-visible:bg-muted",
						tab.current ? "text-primary" : "text-muted-foreground",
					]}
					data-tab={tab.id}
				>
					{#if tab.raised}
						<span
							class="-mt-6 flex size-13 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-card"
						>
							<tab.icon class="size-6" aria-hidden="true" />
						</span>
					{:else}
						<tab.icon class="size-6" aria-hidden="true" strokeWidth={tab.current ? 2.25 : 1.75} />
					{/if}
					<span class="max-w-full truncate">{tab.label}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>
