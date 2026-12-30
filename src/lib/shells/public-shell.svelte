<!--
	@component
	The frame of the pages outside the app shell (signing in, accepting an invitation): the
	app's name above a narrow column, with the language, theme and mode switchers in the corner.
-->
<script lang="ts">
	import FactoryIcon from "@lucide/svelte/icons/factory";
	import type { Snippet } from "svelte";

	import { brand } from "#lib/brand.ts";

	import AppearanceSwitchers from "./appearance-switchers.svelte";
	import BrandMark from "./brand-mark.svelte";

	let { children }: { children: Snippet } = $props();
</script>

<div
	class="relative flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 pt-[calc(4.5rem+env(safe-area-inset-top))] md:p-10 md:pt-20"
>
	<div class="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 flex items-center gap-1">
		<AppearanceSwitchers />
	</div>

	<div class="flex w-full max-w-sm flex-col gap-6">
		<div class="flex items-center gap-2 self-center font-medium">
			<BrandMark icon={FactoryIcon} />
			{brand.name}
		</div>

		{@render children()}
	</div>
</div>
