<!--
	@component
	What a list's toolbar opens on a phone instead of menus: a dialog (in the mobile app a sheet from the foot
	of the screen) with a title, a way back within it (`onback`), and at its foot a button that shows
	what the list has now. What's chosen in it counts at once, so closing it any way keeps it.

	It has no history entry of its own: each choice is one of the list's. In the app going back closes
	it (`data-back-closes`, `src/mobile/app-navigation.svelte`).
-->
<script lang="ts">
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import type { Snippet } from "svelte";

	import { growing } from "#lib/motion.ts";

	import { getListSheet, hasListSheet } from "./sheet.ts";
	import { useTableContext } from "./table.svelte.ts";

	let {
		open = $bindable(false),
		title,
		description,
		onback,
		onclear,
		done,
		trigger,
		children,
	}: {
		open?: boolean;
		title: string;
		/** For screen readers: what one does here. */
		description: string;
		/** Back to what the sheet opened with, if it's somewhere under it. */
		onback?: () => void;
		/** Takes everything chosen here off again, if anything is. */
		onclear?: () => void;
		/** The button at its foot, if not how many rows the list has now. */
		done?: string;
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		children: Snippet;
	} = $props();

	const table = useTableContext();
	/** Until the rows of the latest choice are there, the count is still of the one before. */
	const isLoading = $derived(hasListSheet() && getListSheet().loading);
	/** Only a wait one would notice is said, so the button doesn't flicker at each choice. */
	let isSlow = $state(false);
	$effect(() => {
		if (!isLoading) return;
		const timer = setTimeout(() => (isSlow = true), 500);
		return () => {
			clearTimeout(timer);
			isSlow = false;
		};
	});
	const results = $derived(
		isSlow
			? m.common_table_show_results_loading()
			: m.common_table_show_results({ count: table.getRowCount() }),
	);

	let panel = $state<HTMLElement | null>(null);
	$effect(() => {
		if (panel) return growing(panel) ?? undefined;
	});
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger>
		{#snippet child({ props })}
			{@render trigger({ props })}
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content
		bind:ref={panel}
		class="grid-rows-[auto_minmax(0,1fr)_auto] gap-4 max-sm:max-h-[85dvh]"
		showCloseButton={false}
		data-list-sheet
		data-back-closes
	>
		<Dialog.Header class="flex-row items-center gap-1">
			{#if onback}
				<Button
					variant="ghost"
					size="icon-sm"
					class="-ml-2"
					aria-label={m.common_table_filter_back()}
					onclick={onback}
				>
					<ChevronLeftIcon />
				</Button>
			{/if}
			<Dialog.Title class="min-w-0 flex-1 truncate text-left">{title}</Dialog.Title>
			<Dialog.Description class="sr-only">{description}</Dialog.Description>
			{#if onclear}
				<Button variant="ghost" size="sm" onclick={onclear}>{m.common_table_filter_clear()}</Button>
			{/if}
		</Dialog.Header>
		<div class="-mx-2 min-h-0 overflow-y-auto overscroll-contain px-2">
			{@render children()}
		</div>
		{#if !done}
			<p class="sr-only" role="status">
				{isLoading ? "" : m.common_table_rows({ count: table.getRowCount() })}
			</p>
		{/if}
		<Dialog.Close>
			{#snippet child({ props })}
				<Button {...props} size="lg" class="w-full" data-show-results>
					{done ?? results}
				</Button>
			{/snippet}
		</Dialog.Close>
	</Dialog.Content>
</Dialog.Root>
