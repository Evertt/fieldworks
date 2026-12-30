<!--
	@component
	What a phone page is for doing next (start the job, complete it): under its heading, and in the
	mobile app always in reach at the foot of the screen, over the tabs.
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import { footBar } from "#lib/components/foot-bar.ts";

	let { children }: { children: Snippet } = $props();
</script>

{#if __MOBILE_BACKEND__}
	<!-- Last on the screen, though read here: it can only stick to the foot from the page's end. -->
	<div
		class="sticky bottom-(--tab-bar-height) z-10 order-last flex flex-col gap-2"
		data-foot-action
		{@attach footBar}
	>
		{@render children()}
	</div>
{:else}
	{@render children()}
{/if}
