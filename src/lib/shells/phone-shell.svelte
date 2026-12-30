<!--
	@component
	The shell of every portal made for a phone (the engineer's, the customer's, the planner's): the
	page in one column, which starts with its own `<AppBar>` (`app-bar.svelte`), and the tabs at the
	foot. On a desk's screen (wide, with a mouse) it's shown in a phone (`phone-frame.svelte`), as
	they see it; on a phone or tablet, or in a narrow window, it's the page itself. What differs per
	role (its controls, its feed of changes, its order types) is in its layout, which stays while the
	pages change; the app bar comes and goes with its page. Other attributes go to the shell's element.
-->
<script lang="ts">
	import type { Snippet } from "svelte";
	import type { HTMLAttributes } from "svelte/elements";

	import { provideShellBar } from "./app-bar.ts";
	import NavigationSkeleton from "./navigation-skeleton.svelte";
	import PhoneFrame from "./phone-frame.svelte";

	let {
		group,
		caption,
		controls,
		tabTitle,
		banner,
		tabs,
		children,
		...rest
	}: {
		/** The layout's route group, e.g. `/(mobile)/(engineer)`. */
		group: string;
		/** Under the phone on a desk's screen: whose pages these are. */
		caption: string;
		/** At the end of each page's app bar: the search, the bell, the menu. */
		controls: Snippet;
		/** The tab's title for a page's, where the app bar titles it (the customer portal's). */
		tabTitle?: (title: string) => string;
		/** Between the app bar and the page. */
		banner?: Snippet;
		/** The tab bar, which stays at the screen's foot. */
		tabs: Snippet;
		children: Snippet;
	} & Omit<HTMLAttributes<HTMLDivElement>, "class" | "children"> = $props();

	provideShellBar({
		get controls() {
			return controls;
		},
		get tabTitle() {
			return tabTitle;
		},
	});
</script>

<PhoneFrame {caption} statusOn="primary">
	<!-- On paper only the page (e.g. a work order to print): no bars, and no flex layout, which would
		keep a sheet's named @page (`<PrintSheet>`) from applying. -->
	<div
		{...rest}
		class="phone-shell mx-auto flex min-h-svh w-full max-w-xl flex-col bg-background print:block print:min-h-0"
	>
		<main
			class="relative isolate flex flex-1 flex-col gap-5 px-4 pb-8 has-data-qr-scanner:isolation-auto print:block print:p-0"
		>
			<!-- Outside the page, so it stays while that changes; the app bar is put before it (`-order-1`). -->
			{@render banner?.()}
			{@render children()}
			<NavigationSkeleton {group} class="flex flex-col gap-4">
				{#snippet skeleton()}
					<div
						class="h-[calc(var(--safe-area-top)+3.5rem)] bg-primary in-data-app:bg-transparent"
					></div>
					<div class="flex flex-col gap-4 px-4">
						<Skeleton class="h-6 w-40" />
						<Skeleton class="h-24 rounded-xl" />
						<Skeleton class="h-40 rounded-xl" />
					</div>
				{/snippet}
			</NavigationSkeleton>
		</main>
		{@render tabs()}
	</div>
</PhoneFrame>

<style>
	/* In the phone (`phone-frame.svelte`), as high as its screen rather than the window. */
	@media screen and (min-width: 1024px) and (pointer: fine) {
		.phone-shell {
			min-height: 100%;
		}
	}
</style>
