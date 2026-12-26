<!--
	@component
	The shell of the office's and the engineer's own phone pages (the planner's and the engineer
	portal): a slim header (the way home with the name, what's in `actions`, the menu) and one column,
	with a tab bar at its foot if `foot` gives one. On a desk's screen (wide, with a mouse) it's shown
	in a phone (`phone-frame.svelte`), as they see it; on a phone or tablet, or in a narrow window,
	it's the page itself. What each shell provides its pages (its feed of changes) is in its layout.
-->
<script lang="ts">
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import type { Component, ComponentProps, Snippet } from "svelte";

	import BrandMark from "./brand-mark.svelte";
	import HeaderMenu from "./header-menu.svelte";
	import NavigationSkeleton from "./navigation-skeleton.svelte";
	import { providePhoneBar } from "./phone-bar.svelte.ts";
	import PhoneFrame from "./phone-frame.svelte";

	let {
		group,
		caption,
		home,
		icon,
		me,
		viewAs,
		other,
		actions,
		banner,
		foot,
		children,
	}: {
		/** The layout's route group, e.g. `/(field)`. */
		group: string;
		/** Under the phone on a desk's screen: whose pages these are. */
		caption: string;
		/** Where the name leads: the shell's first page. */
		home: string;
		icon: Component<{ class?: string }>;
		/** Beside the header's menu: the bell, and what else has a state to see at a glance. */
		actions: Snippet;
		/** Between the header and the page. */
		banner?: Snippet;
		/** A bar that stays at the screen's foot. */
		foot?: Snippet;
		children: Snippet;
	} & Pick<ComponentProps<typeof HeaderMenu>, "me" | "viewAs" | "other"> = $props();

	// In the mobile app a page under a tab's has the way back and its name up here.
	const bar = providePhoneBar();
</script>

<PhoneFrame {caption}>
	<div class="phone-shell flex min-h-svh flex-col bg-background">
		<header
			class="sticky top-0 z-10 shrink-0 border-b bg-background/95 pt-(--safe-area-top) backdrop-blur"
			data-phone-header={bar.shown ? "page" : "tab"}
		>
			<div class="flex min-h-14 items-center gap-1 pr-2 pl-4">
				<!-- The way home, as an app's logo is; the rest is in the menu (`header-menu.svelte`). -->
				{#if bar.shown}
					<Button
						href={bar.shown.back.href}
						variant="ghost"
						size="icon"
						aria-label={bar.shown.back.label}
						data-back
					>
						<ChevronLeftIcon class="size-6 in-data-[app=android]:hidden" />
						<ArrowLeftIcon class="size-6 not-in-data-[app=android]:hidden" />
					</Button>
					<span class="min-w-0 flex-1 truncate font-semibold tabular-nums" data-bar-title>
						{bar.shown.title}
					</span>
				{:else}
					<a href={home} class="flex min-h-11 min-w-0 flex-1 items-center gap-2" data-bar-home>
						<BrandMark {icon} />
						<span class="flex min-w-0 flex-col leading-tight">
							<span class="truncate text-[0.9375rem] font-semibold">{me.name}</span>
							<span class="truncate text-[0.8125rem] text-muted-foreground">{me.organization}</span>
						</span>
					</a>
				{/if}
				<div class="flex shrink-0 items-center" data-bar-actions>
					{@render actions()}
					<!-- In the desktop phone frame its menus open in the phone's screen (`BitsConfig`). -->
					<HeaderMenu {me} {viewAs} {other} />
				</div>
			</div>
		</header>
		{@render banner?.()}
		<main
			class={[
				"relative isolate mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-4 has-data-qr-scanner:isolation-auto",
				// A bar at the foot keeps clear of the phone's home indicator itself.
				foot ? "pb-8" : "pb-[calc(var(--safe-area-bottom)+3rem)]",
			]}
		>
			{@render children()}
			<NavigationSkeleton {group} class="flex flex-col gap-4 p-4">
				{#snippet skeleton()}
					<Skeleton class="h-8 w-48" />
					<Skeleton class="h-32" />
					<Skeleton class="h-32" />
				{/snippet}
			</NavigationSkeleton>
		</main>
		{@render foot?.()}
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
