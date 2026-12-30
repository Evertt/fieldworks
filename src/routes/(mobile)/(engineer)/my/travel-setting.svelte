<script lang="ts">
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";

	import { getTravel } from "./travel-assistance.svelte.ts";
	const travel = getTravel();
	const id = $props.id();
</script>

<details class="text-sm">
	<summary class="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-primary">
		{m.portal_snapshots()}
		<ChevronDownIcon class="size-4" />
	</summary>
	<p class="text-muted-foreground" {id}>{m.portal_snapshots_notice()}</p>
	<div class="flex min-h-12 items-center justify-between gap-2">
		<label for="{id}-opt">{m.portal_snapshots()}</label>
		<Switch
			id="{id}-opt"
			checked={travel.enabled}
			onCheckedChange={travel.set}
			aria-describedby={id}
		/>
	</div>
</details>
{#if travel.denied}<p class="text-sm text-muted-foreground">{m.portal_snapshots_denied()}</p>{/if}
