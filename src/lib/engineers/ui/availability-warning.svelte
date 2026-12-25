<script lang="ts">
	import { isDay } from "#lib/dates.ts";

	import { getAbsences } from "./availability.remote.ts";
	let {
		engineerId,
		day,
		until,
	}: {
		engineerId?: string;
		day?: string;
		/** The last day, for a job of several. */
		until?: string;
	} = $props();
	const rows = $derived(
		engineerId && isDay(day)
			? await getAbsences(isDay(until) && until > day ? { from: day, until } : day)
			: [],
	);
</script>

{#each rows.filter((row) => String(row.engineerId) === engineerId) as row}
	<p role="alert" class="font-medium text-destructive">
		{row.label ? m.engineers_away_warning({ reason: row.label }) : m.engineers_away_notice()}
	</p>
{/each}
