<!--
	@component
	The tab bar at the foot of a phone shell, as a phone app's: the customer's, the engineer's and the
	planner's. Give it the shell's tabs. A tab is marked on its page and those under it, unless it says
	itself when (`current`, with `at()` or `under()`). It stays at the foot while the page scrolls, above a phone's
	home indicator (`--safe-area-bottom`), as high as `--tab-bar-height` (`layout.css`). A `raised` tab
	(the customer's scanner, in the middle) stands out over the bar.
-->
<script lang="ts" module>
	import { page } from "$app/state";
	import type { Component } from "svelte";

	export interface Tab {
		id: string;
		label: string;
		href: string;
		icon: Component;
		/** Whether it's marked, where that's not on the pages under its `href`. */
		current?: boolean;
		raised?: boolean;
		/** In the iPhone app beside the other tabs, in a circle of its own, as `raised` is too. */
		apart?: boolean;
	}

	/** The page shown and `href` as paths: a server-rendered `resolve()` is relative to the page. */
	const paths = (href: string) =>
		[page.url.pathname, new URL(href, page.url.href).pathname] as const;

	/** Whether the page shown is `href`'s. */
	export function at(href: string) {
		const [shown, path] = paths(href);
		return shown === path;
	}

	/** Whether the page shown is `href`'s or one under it. */
	export function under(href: string) {
		const [shown, path] = paths(href);
		return shown === path || shown.startsWith(`${path}/`);
	}
</script>

<script lang="ts">
	let { label, tabs }: { /** What the tabs are of. */ label: string; tabs: Tab[] } = $props();

	const isCurrent = (tab: Tab) => tab.current ?? under(tab.href);
	/** The tab an iPhone's bar shrinks to (`native.css`): the one shown, or the first on a page of none. */
	const inRow = $derived(tabs.filter((tab) => !tab.apart && !tab.raised));
	const kept = $derived(inRow.find(isCurrent) ?? inRow[0]);
</script>

<nav
	class="tab-bar sticky bottom-0 z-20 h-(--tab-bar-height) border-t bg-card/95 pb-(--safe-area-bottom) backdrop-blur print:hidden"
	aria-label={label}
	data-tab-bar
>
	<ul
		class="grid h-full auto-cols-fr grid-flow-col"
		style:--tabs={inRow.length}
		style:--tab={Math.max(0, inRow.indexOf(kept))}
		data-none={!inRow.some(isCurrent) || undefined}
	>
		{#each tabs as tab (tab.id)}
			{const current = $derived(isCurrent(tab))}
			<li
				class="flex min-w-0"
				style:--i={inRow.indexOf(tab)}
				data-apart={tab.apart || tab.raised || undefined}
				data-kept={tab === kept || undefined}
			>
				<a
					href={tab.href}
					aria-current={current ? "page" : undefined}
					class={[
						"flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 pt-1.5 pb-1 text-[0.6875rem] leading-none font-medium outline-none focus-visible:bg-muted",
						current ? "text-primary" : "text-muted-foreground",
					]}
					data-tab={tab.id}
				>
					{#if tab.raised}
						<span
							data-tab-icon="raised"
							class="-mt-6 flex size-13 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-card"
						>
							<tab.icon class="size-6" aria-hidden="true" />
						</span>
					{:else}
						<span class="flex items-center justify-center" data-tab-icon>
							<tab.icon class="size-6" aria-hidden="true" strokeWidth={current ? 2.25 : 1.75} />
						</span>
					{/if}
					<span class="max-w-full truncate" data-tab-label>{tab.label}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>
