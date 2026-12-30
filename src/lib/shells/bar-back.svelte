<!--
	@component
	The way back at the start of a phone page's bar (`app-bar.svelte`, and the office's in the mobile
	app): an arrow as the phone's own apps have it. In the app it goes back to the page before
	(`data-back`, `src/mobile/app-navigation.svelte`), elsewhere to `href`, the page above this one.
-->
<script lang="ts">
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";

	let { href, label }: { href: string; label: string } = $props();
</script>

<Button
	variant="ghost"
	size="icon"
	class="rounded-full"
	{href}
	aria-label={label}
	data-back="before"
>
	<ChevronLeftIcon class="size-6 in-data-[app=android]:hidden" />
	<ArrowLeftIcon class="size-6 not-in-data-[app=android]:hidden" />
</Button>
