<!--
	@component
	A unit's first maintenance plan, in its page's "Add" row.
-->
<script lang="ts">
	import CalendarSyncIcon from "@lucide/svelte/icons/calendar-sync";

	import AddFirst from "#lib/components/add-first.svelte";

	import PlanDialog from "../../form/plan-dialog.svelte";
	import { getUnitPlans } from "../../plans.remote.ts";

	let { serialNumber }: { serialNumber: string } = $props();

	const data = $derived(await getUnitPlans(serialNumber));
</script>

<AddFirst empty={!data.plans.length} label={m.maintenance_add_first()} icon={CalendarSyncIcon}>
	{#snippet children(dialog)}
		<PlanDialog bind:open={dialog.open} equipmentId={data.unit.id} />
	{/snippet}
</AddFirst>
