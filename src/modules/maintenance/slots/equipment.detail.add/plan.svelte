<!--
	@component
	A unit's first maintenance plan, in its page's "Add" row.
-->
<script lang="ts">
	import CalendarSyncIcon from "@lucide/svelte/icons/calendar-sync";

	import PlanDialog from "../../form/plan-dialog.svelte";
	import { getUnitPlans } from "../../plans.remote.ts";

	let { serialNumber }: { serialNumber: string } = $props();

	const data = $derived(await getUnitPlans(serialNumber));
	let adding = $state(false);
</script>

{#if !data.plans.length}
	<Button variant="outline" size="sm" onclick={() => (adding = true)}>
		<CalendarSyncIcon data-icon="inline-start" />
		{m.maintenance_add_first()}
	</Button>
{/if}
<!-- The dialog stays when the button goes, to close as any other once the first is saved. -->
<PlanDialog equipmentId={data.unit.id} bind:open={adding} />
