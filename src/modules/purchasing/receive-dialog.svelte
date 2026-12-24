<!--
	@component
	Takes what came of a purchase order into stock: how much of each material, and where it goes. It
	starts with everything that's still to come.
-->
<script lang="ts">
	import PackageCheckIcon from "@lucide/svelte/icons/package-check";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import { PlaceField } from "#modules/materials/api/components.ts";
	import { formatQuantity } from "#modules/materials/api/quantity.ts";

	import { outstanding } from "./model.ts";
	import { type getPurchase, receiveGoods } from "./purchasing.remote.ts";

	let { purchase }: { purchase: Awaited<ReturnType<typeof getPurchase>> } = $props();

	const form = $derived(receiveGoods.for(String(purchase.order.id)));
	const lines = $derived(purchase.lines.filter((line) => outstanding(line) > 0));
</script>

<FormDialog
	{form}
	title={m.purchasing_receive_title({ number: purchase.order.number })}
	submitLabel={m.purchasing_receive()}
	hidden={{ id: String(purchase.order.id), revision: String(purchase.order.revision) }}
	done={m.purchasing_received_done()}
	class="max-h-[90dvh] overflow-y-auto"
	reset
>
	{#snippet trigger(props)}
		<Button {...props}>
			<PackageCheckIcon data-icon="inline-start" />
			{m.purchasing_receive()}
		</Button>
	{/snippet}
	<Field.FieldGroup>
		<PlaceField
			field={form.fields.locationId}
			label={m.purchasing_receive_place()}
			places={purchase.places}
		/>
		{#each lines as line, index (line.id)}
			{@const fields = form.fields.lines[index]}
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
