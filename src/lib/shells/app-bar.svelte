<!--
	@component
	The app bar of the phone shells (`phone-shell.svelte`), at the top of each of their pages and
	their modules' pages, as a phone app's: in the primary colour, the page's title (its `<h1>`) with
	what it's about under it (a unit, an order's number), a way back on a page below a tab's, the
	page's own buttons, and the role's controls (`app-bar.ts`: the search, the bell, the menu). It
	stays at the top while the page scrolls, and runs under a phone's status bar (`--safe-area-top`,
	`phone-frame.svelte`). In the customer portal it also titles the browser's tab; elsewhere a page
	has its own `<title>`.

	A page places it first in its markup; the shell's column gives the room around it.
-->
<script lang="ts">
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import type { Snippet } from "svelte";

	import { shellBar } from "./app-bar.ts";

	let {
		title,
		subtitle,
		href,
		back,
		actions,
	}: {
		title: string;
		/** What the page is about, under its title: e.g. the unit a breakdown is reported of. */
		subtitle?: string | null;
		/** The page of what the title names, if it's another record's (an order's customer). */
		href?: string;
		/** The page above this one, where the back arrow goes. None on a tab's own page. */
		back?: { href: string; label: string };
		/** The page's own buttons, before the role's controls. */
		actions?: Snippet;
	} = $props();

	const shell = shellBar();
</script>

<svelte:head>
	{#if shell?.tabTitle}
		<title>{shell.tabTitle(title)}</title>
	{/if}
</svelte:head>

<header
	class="app-bar sticky top-0 z-20 -order-1 -mx-4 bg-primary pt-(--safe-area-top) text-primary-foreground print:hidden"
	data-app-bar
>
	<div class="flex min-h-14 items-center gap-1 px-2">
		{#if back}
			<Button
				variant="ghost"
				size="icon"
				class="rounded-full"
				href={back.href}
				aria-label={back.label}
				data-app-bar-back
				data-back="before"
			>
				<ChevronLeftIcon class="size-6 in-data-[app=android]:hidden" />
				<ArrowLeftIcon class="size-6 not-in-data-[app=android]:hidden" />
			</Button>
		{:else}
			<span class="w-2 shrink-0"></span>
		{/if}
		<div class="relative flex min-w-0 flex-1 flex-col py-2">
			<h1 class="truncate text-[1.0625rem] leading-snug font-semibold">
				{#if href}
					<!-- The whole of the bar's middle, for a thumb. -->
					<a class="underline-offset-4 after:absolute after:inset-0 hover:underline" {href}
						>{title}</a
					>
				{:else}
					{title}
				{/if}
			</h1>
			{#if subtitle}
				<p class="truncate text-[0.8125rem] leading-snug opacity-85" data-app-bar-subtitle>
					{subtitle}
				</p>
			{/if}
		</div>
		<div class="flex shrink-0 items-center">
			{@render actions?.()}
			{@render shell?.controls()}
		</div>
	</div>
</header>

<style>
	/* Its buttons in the bar's colours, those that open something too (their slot is the trigger's). */
	.app-bar :global(.group\/button) {
		color: inherit;
		border-radius: 9999px;
	}
	.app-bar :global(.group\/button:is(:hover, [aria-expanded="true"])) {
		background-color: color-mix(in oklab, var(--primary-foreground) 16%, transparent);
		color: inherit;
	}
	.app-bar :global([data-notification-dot]) {
		--tw-ring-color: var(--primary);
	}
	/* The recording's red, told from the bar's colour. */
	.app-bar :global([data-phase="recording"] .bg-destructive:not(.animate-ping)) {
		box-shadow: 0 0 0 2px var(--primary-foreground);
	}
	.app-bar :global([data-slot="bug-report-button"] svg) {
		color: inherit;
	}
</style>
