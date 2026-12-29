<!--
	@component
	The fields of the purchase order's dialog (`purchase-dialog.svelte`), shown while it's open: they
	load the suppliers and materials to choose from. A material comes with what it cost last time.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import type { lineItems } from "#lib/components/form/line-items.svelte.ts";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { type LineRow, newLineRow } from "./line-row.ts";
	import { MAX_LINES } from "./model.ts";
	import { type getPurchase, getPurchaseChoices, type storePurchase } from "./purchasing.remote.ts";

	let {
		order,
		supplierId,
		form,
		lines,
	}: {
		/** The draft being changed; none for a new one. */
		order?: Awaited<ReturnType<typeof getPurchase>>["order"];
		supplierId?: number | null;
		form: Pick<typeof storePurchase, "fields">;
		lines: ReturnType<typeof lineItems<LineRow>>;
	} = $props();

	const choices = $derived(await getPurchaseChoices());
	const fields = $derived(form.fields);
	const materials = $derived(
		choices.materials.map(({ id, sku, name }) => ({
			value: String(id),
			label: `${name} (${sku})`,
		})),
	);
	function pick(line: LineRow, value: string) {
		line.materialId = value;
		const cost = choices.materials.find(({ id }) => String(id) === value)?.unitCost;
		line.unitCost = (cost ?? 0) / 100;
	}
</script>

<Field.FieldGroup>
	<SelectField
		field={fields.supplierId}
		label={m.purchasing_supplier()}
		placeholder={m.purchasing_supplier_required()}
		value={supplierId ? String(supplierId) : ""}
		options={choices.suppliers.map(({ id, name }) => ({ value: String(id), label: name }))}
	/>
	<div class="grid grid-cols-2 gap-3">
		<TextField
			field={fields.expectedOn}
			type="date"
			label={m.purchasing_expected()}
			value={order?.expectedOn?.toString()}
		/>
		<TextField field={fields.reference} label={m.purchasing_reference()} value={order?.reference} />
	</div>
	{#each lines.rows as line, index (line.key)}
		{const f = $derived(fields.lines[index])}
		<fieldset class="flex flex-col gap-3 rounded-lg border p-3">
			<legend class="px-1 text-sm font-medium">
				{m.purchasing_line_n({ n: formatNumber(index + 1) })}
			</legend>
			<div class="flex items-end gap-2">
				<SelectField
					class="min-w-0 flex-1"
					field={f.materialId}
					label={m.purchasing_material()}
					placeholder={m.purchasing_material()}
					options={materials}
					value={line.materialId}
					onvalue={(value) => pick(line, value)}
				/>
				{#if lines.rows.length > 1}
					<Button
						variant="ghost"
						size="icon"
						aria-label={m.purchasing_line_remove()}
						onclick={() => lines.remove(index)}
					>
						<Trash2Icon />
					</Button>
				{/if}
			</div>
			<div class="grid grid-cols-2 gap-3">
				<NumberField
					field={f.quantity}
					label={m.purchasing_quantity()}
					min={0.01}
					step={0.01}
					value={line.quantity}
					onvalue={(value) => (line.quantity = value)}
				/>
				<NumberField
					field={f.unitCost}
					label={m.purchasing_unit_cost()}
					min={0}
					step={0.01}
					value={line.unitCost}
					onvalue={(value) => (line.unitCost = value)}
				/>
			</div>
		</fieldset>
	{/each}
	{#if lines.rows.length < MAX_LINES}
		<Button variant="outline" onclick={() => lines.add(newLineRow())}>
			<PlusIcon data-icon="inline-start" />
			{m.purchasing_line_add()}
		</Button>
	{/if}
	<TextField
		field={fields.remarks}
		label={m.purchasing_supplier_message()}
		value={order?.remarks}
		multiline
	/>
</Field.FieldGroup>
