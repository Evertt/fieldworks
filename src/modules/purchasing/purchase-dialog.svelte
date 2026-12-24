<!--
	@component
	Writes a purchase order, or changes a draft (`purchase`): the supplier, when it's expected, and the
	materials with what they cost. A material comes with what it cost last time. `start` fills a new
	one in, e.g. with what's running low at one supplier.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import type { ComponentProps, Snippet } from "svelte";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { MAX_LINES } from "./fields.ts";
	import { getPurchaseChoices, type getPurchase, storePurchase } from "./purchasing.remote.ts";

	type Purchase = Awaited<ReturnType<typeof getPurchase>>;
	type Line = { materialId: number; quantity: number; unitCost: number };
	let {
		purchase,
		start,
		label,
		variant = "default",
		onsaved,
	}: {
		purchase?: Pick<Purchase, "order" | "lines">;
		start?: { key: string; supplierId: number | null; lines: Line[] };
		/** The button that opens it. */
		label: string;
		variant?: ComponentProps<typeof Button>["variant"];
		/** Gets its number. */
		onsaved?: (number: string) => void;
	} = $props();

	const choices = $derived(await getPurchaseChoices());
	const form = $derived(storePurchase.for(String(purchase?.order.id ?? start?.key ?? "new")));
	const fields = $derived(form.fields);

	let next = 0;
	const row = (line?: Line) => ({ key: next++, line });
	const saved = $derived(purchase?.lines ?? start?.lines);
	let lines = $derived(saved?.length ? saved.map(row) : [row()]);

	const supplierId = $derived(purchase?.order.supplierId ?? start?.supplierId);
	const materials = $derived(
		choices.materials.map(({ id, sku, name }) => ({
			value: String(id),
			label: `${name} (${sku})`,
		})),
	);
	function pick(value: string, index: number) {
		const cost = choices.materials.find(({ id }) => String(id) === value)?.unitCost;
		fields.lines[index].unitCost.set((cost ?? 0) / 100);
	}
</script>

{#snippet amount(line: Line | undefined, index: number)}
	{@const f = fields.lines[index]}
	<div class="grid grid-cols-2 gap-3">
		<NumberField
			field={f.quantity}
			label={m.purchasing_quantity()}
			value={line?.quantity ?? 1}
			min={0.01}
			step={0.01}
		/>
		<NumberField
			field={f.unitCost}
			label={m.purchasing_unit_cost()}
			value={(line?.unitCost ?? 0) / 100}
			min={0}
			step={0.01}
		/>
	</div>
{/snippet}

<FormDialog
	{form}
	title={purchase
		? m.purchasing_supplier_edit({ name: purchase.order.number })
		: m.purchasing_new()}
	hidden={{
		revision: purchase ? String(purchase.order.revision) : undefined,
		id: purchase ? String(purchase.order.id) : "",
	}}
	done={m.purchasing_saved()}
	ondone={(number) => {
		if (number) onsaved?.(number);
	}}
	reset={!purchase}
	class="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
>
	{#snippet trigger(props)}<Button {...props} {variant}>{label}</Button>{/snippet}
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
				value={purchase?.order.expectedOn?.toString()}
			/>
			<TextField
				field={fields.reference}
				label={m.purchasing_reference()}
				value={purchase?.order.reference}
			/>
		</div>
		{#each lines as { key, line }, index (key)}
			<fieldset class="flex flex-col gap-3 rounded-lg border p-3">
				<legend class="px-1 text-sm font-medium">
					{m.purchasing_line_n({ n: formatNumber(index + 1) })}
				</legend>
				<div class="flex items-end gap-2">
					<SelectField
						class="min-w-0 flex-1"
						field={fields.lines[index].materialId}
						label={m.purchasing_material()}
						placeholder={m.purchasing_material()}
						value={line ? String(line.materialId) : ""}
						options={materials}
						onchange={(value) => pick(value, index)}
					/>
					{#if lines.length > 1}
						<Button
							variant="ghost"
							size="icon"
							aria-label={m.purchasing_line_remove()}
							onclick={() => (lines = lines.filter((each) => each.key !== key))}
						>
							<Trash2Icon />
						</Button>
					{/if}
				</div>
				{@render amount(line, index)}
			</fieldset>
		{/each}
		{#if lines.length < MAX_LINES}
			<Button variant="outline" onclick={() => (lines = [...lines, row()])}>
				<PlusIcon data-icon="inline-start" />
				{m.purchasing_line_add()}
			</Button>
		{/if}
		<TextField
			field={fields.remarks}
			label={m.purchasing_supplier_message()}
			value={purchase?.order.remarks}
			multiline
		/>
	</Field.FieldGroup>
</FormDialog>
