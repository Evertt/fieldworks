<script lang="ts">
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";

	import { currentDay, mondayOf } from "#lib/dates.ts";
	import { formatDate } from "#lib/i18n/index.ts";
	let { start, base }: { start: Temporal.PlainDate; base: string } = $props();
	const href = (weeks: number) => base + "?day=" + start.add({ weeks }).toString();
</script>

<nav class="flex flex-wrap items-center justify-between gap-2">
	<Button size="icon" variant="outline" aria-label={m.workforce_previous()} href={href(-1)}
		><ChevronLeftIcon /></Button
	>
	<div class="text-center text-sm font-semibold">
		{formatDate.range(start, start.add({ days: 6 }))}
	</div>
	<Button size="icon" variant="outline" aria-label={m.workforce_next()} href={href(1)}
		><ChevronRightIcon /></Button
	>
	{#if !start.equals(mondayOf(currentDay()))}<Button variant="ghost" href={base}
			>{m.workforce_today()}</Button
		>{/if}
</nav>
