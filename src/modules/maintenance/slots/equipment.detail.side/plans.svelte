<!--
	@component
	The maintenance module's card on a unit of equipment's page (`equipment.detail.side`,
	`#lib/equipment/extensions.ts`): the unit's plans, with their interval, next visit and last
	order, to add, edit, pause and delete. Nothing without plans: the page's "Add" row
	offers the first (`equipment.detail.add`).
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";

	import PlanRow from "../../detail/plan-row.svelte";
	import PlanDialog from "../../form/plan-dialog.svelte";
	import { getUnitPlans } from "../../plans.remote.ts";

	let { serialNumber }: { serialNumber: string } = $props();

	const data = $derived(await getUnitPlans(serialNumber));
	const unitId = $derived(data.unit.id);
	// Each plan is logged as a part of its unit.
	refreshOnRecordChange(
		() => ({ type: "equipment", id: unitId }),
		() => getUnitPlans(serialNumber).refresh(),
	);
	let adding = $state(false);
</script>

{#if data.plans.length}
	<Card.Root data-maintenance-plans>
		<Card.Header>
			<Card.Title>{m.maintenance_card_title()}</Card.Title>
			<Card.Description>{m.maintenance_card_description()}</Card.Description>
			<Card.Action>
				<Button variant="outline" size="sm" onclick={() => (adding = true)}>
					<PlusIcon data-icon="inline-start" />
					{m.maintenance_add()}
				</Button>
			</Card.Action>
		</Card.Header>
		<Card.Content>
			<ul class="flex flex-col divide-y">
				{#each data.plans as plan (plan.id)}
					<PlanRow {plan} equipmentId={data.unit.id} />
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
{/if}

<PlanDialog equipmentId={data.unit.id} bind:open={adding} />
