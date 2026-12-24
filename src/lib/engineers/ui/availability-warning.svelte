<script lang="ts">
	import { isDay } from "#lib/dates.ts";

	import { getAbsences } from "./availability.remote.ts";
	let { engineerId, day }: { engineerId?: string; day?: string } = $props();
	const rows = $derived(engineerId && isDay(day) ? await getAbsences(day) : []);
</script>

{#each rows.filter((row) => String(row.engineerId) === engineerId) as row}
	<p role="alert" class="font-medium text-destructive">
		{row.label ? m.engineers_away_warning({ reason: row.label }) : m.engineers_away_notice()}
	</p>
{/each}
