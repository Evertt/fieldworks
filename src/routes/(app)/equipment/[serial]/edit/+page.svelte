<script lang="ts">
	import { resolve } from "$app/paths";

	import EditedRecord from "#lib/components/form/edited-record.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import { EquipmentForm } from "#lib/equipment/components.ts";
	import {
		getEquipment,
		getEquipmentFormOptions,
		updateEquipment,
	} from "#lib/equipment/remotes.ts";

	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const { unit, orderCount } = $derived(await getEquipment(params.serial));
	/** The unit first: its options may be newer, but older ones could miss its location. */
	async function refresh() {
		await getEquipment(params.serial).refresh();
		await getEquipmentFormOptions().refresh();
	}
	const unitHref = $derived(resolve("/(app)/equipment/[serial]", { serial: unit.serialNumber }));
</script>

<PageHeader
	title={m.equipment_edit_title({ serial: unit.serialNumber })}
	description="{unit.manufacturer} {unit.model}"
	breadcrumbs={[
		{ label: m.equipment_title(), href: resolve("/(app)/equipment") },
		{ label: unit.serialNumber, href: unitHref },
		{ label: m.common_edit() },
	]}
/>

{#key unit.serialNumber}
	<EditedRecord type="equipment" record={unit} {refresh}>
		<EquipmentForm
			form={updateEquipment}
			{unit}
			{orderCount}
			options={await getEquipmentFormOptions()}
			cancelHref={unitHref}
		/>
	</EditedRecord>
{/key}
