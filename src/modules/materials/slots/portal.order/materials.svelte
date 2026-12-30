<!--
	@component
	The materials card on an engineer's page of one of their orders (`portal.order`): what they used,
	which they can change while the job is in progress.
-->
<script lang="ts">
	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import { signedRows, watchSignedWork } from "#lib/shells/engineer/visit-edits.svelte.ts";

	import { formatQuantity } from "../../display.ts";
	import FieldMaterialsForm from "../../engineer/materials-form.svelte";
	import { getFieldMaterials } from "../../engineer/materials.remote.ts";
	import LooseParts from "../../loose/loose-parts.svelte";

	let { number, id }: { number: string; id: number } = $props();

	let looseParts = $state<ReturnType<typeof LooseParts>>();

	const data = $derived(await getFieldMaterials(number));
	// A stock transfer or a fresh line id doesn't change what was used.
	watchSignedWork(m.portal_materials_changed, () => [
		signedRows(data.lines, (line) => [line.materialId, line.name, line.unit, line.quantity]),
		signedRows(data.loose, (part) => [part.name, part.unit, part.quantity]),
	]);
	// The order's lines saved, here or by the office.
	refreshOnRecordChange(
		() => ({ type: "order", id }),
		() => getFieldMaterials(number).refresh(),
	);
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.materials_portal_title()}</Card.Title>
		<Card.Description>
			{data.canChange ? m.materials_portal_work() : m.materials_portal_done()}
		</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if data.canChange}
			{#key data.orderId}
				<FieldMaterialsForm
					orderId={data.orderId}
					lines={data.lines}
					onoutside={(name) => looseParts?.add(name)}
				/>
			{/key}
		{:else if data.lines.length}
			<ul class="flex flex-col divide-y">
				{#each data.lines as line (line.id)}
					<li class="flex justify-between gap-4 py-2">
						<span>
							{line.name}
							{#if line.place}
								<span class="block text-sm text-muted-foreground">{line.place}</span>
							{/if}
						</span>
						<span class="text-muted-foreground tabular-nums">
							{formatQuantity(line.quantity, line.unit)}
						</span>
					</li>
				{/each}
			</ul>
		{:else if !data.loose.length}
			<p class="text-sm text-muted-foreground">{m.materials_portal_none()}</p>
		{/if}
		{#if data.canChange || data.loose.length}
			<section class="flex flex-col gap-2 border-t pt-4">
				<h3 class="font-medium">{m.materials_loose_title()}</h3>
				{#if data.canChange}
					<p class="text-sm text-muted-foreground">{m.materials_loose_portal_description()}</p>
				{/if}
				<LooseParts
					bind:this={looseParts}
					orderId={data.orderId}
					parts={data.loose}
					canChange={data.canChange}
					audience="engineer"
				/>
			</section>
		{/if}
	</Card.Content>
</Card.Root>
