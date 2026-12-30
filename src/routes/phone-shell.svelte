<!--
	@component
	The shell of the office's and the engineer's own phone pages (the planner's and the engineer
	portal): a slim header (`phone-header.svelte`) and one column,
	with a tab bar at its foot if `foot` gives one. On a desk's screen (wide, with a mouse) it's shown
	in a phone (`phone-frame.svelte`), as they see it; on a phone or tablet, or in a narrow window,
	it's the page itself. What each shell provides its pages (its feed of changes) is in its layout.
-->
<script lang="ts">
	import type { ComponentProps, Snippet } from "svelte";

	import { providePhoneBar } from "#lib/components/phone-bar.svelte.ts";
	import NavigationSkeleton from "#lib/shells/navigation-skeleton.svelte";
	import PhoneFrame from "#lib/shells/phone-frame.svelte";

	import PhoneHeader from "./phone-header.svelte";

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
		/** The layout's route group, e.g. `/(mobile)/(engineer)`. */
		group: string;
		/** Under the phone on a desk's screen: whose pages these are. */
		caption: string;
		/** Between the header and the page. */
		banner?: Snippet;
		/** A bar that stays at the screen's foot. */
		foot?: Snippet;
		children: Snippet;
	} & Omit<ComponentProps<typeof PhoneHeader>, "bar" | "above"> = $props();

	// In the mobile app a page under a tab's has the way back and its name up here.
	const bar = providePhoneBar();
</script>

<PhoneFrame {caption}>
	<div class="phone-shell flex min-h-svh flex-col bg-background">
		<PhoneHeader {home} {icon} {me} {viewAs} {other} {actions} {bar} />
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
