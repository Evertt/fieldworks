<!--
	@component
	The header of the shells made for a phone (`phone-shell.svelte`), and of the office's pages in the
	mobile app, so it's the same on every page there: the way home with the name or, on a page under a
	tab's in the app, the way back and the page's name (`phone-bar.svelte.ts`), then what's in `actions`
	(the search, the bell), and the menu.
-->
<script lang="ts">
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import type { Component, ComponentProps, Snippet } from "svelte";

	import { providePhoneBar } from "#lib/components/phone-bar.svelte.ts";
	import BrandMark from "#lib/shells/brand-mark.svelte";

	import HeaderMenu from "./header-menu.svelte";

	let {
		home,
		icon,
		me,
		viewAs,
		other,
		actions,
		above,
		bar,
	}: {
		/** Where the name leads: the shell's first page. */
		home: string;
		icon: Component<{ class?: string }>;
		/** Beside the menu: the search, the bell, and what else has a state to see at a glance. */
		actions: Snippet;
		/** The page above a page that doesn't say itself, where each has one (the office's: More). */
		above?: { href: string; label: string };
		/** The shell's (`providePhoneBar()`), which its pages title. */
		bar: ReturnType<typeof providePhoneBar>;
	} & Pick<ComponentProps<typeof HeaderMenu>, "me" | "viewAs" | "other"> = $props();

	const back = $derived(bar.shown?.back ?? above);
	const hidden = $derived(!!bar.shown?.repeats && bar.headingInView);
</script>

<header
	class="sticky top-0 z-10 shrink-0 border-b bg-background/95 pt-(--safe-area-top) backdrop-blur print:hidden"
	data-phone-header={back ? "page" : "tab"}
>
	<div class="flex min-h-14 items-center gap-1 pr-2 pl-4">
		{#if back}
			<Button
				href={back.href}
				variant="ghost"
				size="icon"
				aria-label={m.common_back()}
				data-back="before"
			>
				<ChevronLeftIcon class="size-6 in-data-[app=android]:hidden" />
				<ArrowLeftIcon class="size-6 not-in-data-[app=android]:hidden" />
			</Button>
			<span
				class="min-w-0 flex-1 truncate font-semibold tabular-nums"
				data-bar-title={hidden ? "hidden" : ""}
				aria-hidden={hidden || undefined}
			>
				{bar.shown?.title}
			</span>
		{:else}
			<!-- The way home, as an app's logo is; the rest is in the menu (`header-menu.svelte`). -->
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
