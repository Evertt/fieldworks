<!--
	@component
	A unit's status as a badge, coloured by what it means. A planned unit whose state asks for more
	(critical or attention) gets a small mark in that colour beside it: the work is in hand, but this
	is what it's for.
-->
<script lang="ts">
	import EnumBadge from "#lib/components/enum-badge.svelte";

	import { unitStatusDisplay } from "../display.ts";
	import type { Concern, UnitStatus } from "../model.ts";

	let { status, concern }: { status: UnitStatus; concern?: Concern } = $props();

	const marked = $derived(status === "planned" && concern && concern !== "ok" ? concern : null);
</script>

<span class="inline-flex items-center gap-1.5" data-status={status}>
	<EnumBadge display={unitStatusDisplay} value={status} />
	{#if marked}
		{const text = $derived(
			m.condition_underlying({
				status: unitStatusDisplay[marked].label,
			}),
		)}
		<span
			class={[
				"size-2 shrink-0 rounded-full",
				marked === "critical" ? "bg-destructive" : "bg-warning",
			]}
			title={text}
			data-concern={marked}
		></span>
		<span class="sr-only">{text}</span>
	{/if}
</span>
