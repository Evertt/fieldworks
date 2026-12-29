<!--
	@component
	Takes what came of a purchase order into stock: how much of each material, and where it goes. It
	starts with everything that's still to come.
-->
<script lang="ts">
	import PackageCheckIcon from "@lucide/svelte/icons/package-check";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import { PlaceField } from "#modules/materials/api/components.ts";
	import { formatQuantity } from "#modules/materials/api/quantity.ts";

	import { outstanding, receiptBatches } from "./model.ts";
	import { type getPurchase, receiveGoods } from "./purchasing.remote.ts";

	let { purchase }: { purchase: Awaited<ReturnType<typeof getPurchase>> } = $props();

	const batches = $derived(receiptBatches(purchase.lines));
</script>

{#each batches as latest, batch (batch)}
	{const shown = $derived(
		new ShownRecord(() => ({ ...purchase.order, lines: latest })),
	)}{const lines = $derived(shown.record.lines)}{const form = $derived(receiveGoods.for(shown.key))}
	<FormDialog
		bind:open={shown.open}
		{form}
		title={m.purchasing_receive_title({ number: purchase.order.number })}
		submitLabel={m.purchasing_receive()}
		hidden={{ id: String(shown.record.id), version: shown.version }}
		done={m.purchasing_received_done()}
		reset
	>
		{#snippet trigger(props)}
			<Button {...props}>
				<PackageCheckIcon data-icon="inline-start" />
				{m.purchasing_receive()}{#if batches.length > 1}
					({batch + 1}/{batches.length}){/if}
			</Button>
		{/snippet}
		<Field.FieldGroup>
			<PlaceField
				field={form.fields.locationId}
				label={m.purchasing_receive_place()}
				places={purchase.places}
			/>
			{#each lines as line, index (line.id)}
				{const fields = $derived(form.fields.lines[index])}
				<input {...fields.lineId.as("hidden", String(line.id))} />
				<NumberField
					field={fields.quantity}
					label={m.purchasing_receive_line({
						material: line.name,
						quantity: formatQuantity(outstanding(line), line.unit),
					})}
					value={outstanding(line)}
					min={0}
					step={0.01}
				/>
			{/each}
		</Field.FieldGroup>
	</FormDialog>
{/each}
