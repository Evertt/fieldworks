<!--
	@component
	The fields of the quotation editor (`edit.svelte`), shown while it's open: they load the customers
	and the catalogue to choose from.
-->
<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import type { lineItems } from "#lib/components/form/line-items.svelte.ts";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { type LineRow, newLineRow, startingPrice } from "./line-row.ts";
	import { kinds, type Line } from "./model.ts";
	import {
		type getQuotation,
		getQuotationChoices,
		type saveQuotation,
	} from "./quotations.remote.ts";

	let {
		offer,
		form,
		lines,
	}: {
		offer?: Awaited<ReturnType<typeof getQuotation>>["items"][number];
		form: Pick<typeof saveQuotation, "fields">;
		lines: ReturnType<typeof lineItems<LineRow>>;
	} = $props();

	const choices = $derived(await getQuotationChoices());
	const fields = $derived(form.fields);
	const types = $derived(
		kinds.map((kind) => ({
			value: kind,
			label: {
				text: m.quotations_text,
				labour: m.quotations_labour,
				material: m.quotations_material,
			}[kind](),
		})),
	);
	const materials = $derived(
		choices.catalog.map((item) => ({
			value: String(item.id),
			label: item.sku + " · " + item.name,
		})),
	);
	function pickKind(line: LineRow, kind: Line["kind"]) {
		if (line.unitPrice === startingPrice(line.kind)) line.unitPrice = startingPrice(kind);
		line.kind = kind;
	}
	function pickMaterial(line: LineRow, value: string) {
		line.materialId = value;
		const item = choices.catalog.find((each) => String(each.id) === value);
		if (!item) return;
		line.description = item.name;
		line.unitPrice = item.price / 100;
	}
</script>

<Field.FieldGroup>
	{#if offer}<input {...fields.customerId.as("hidden", String(offer.customerId))} />{:else}
		<SelectField
			field={fields.customerId}
			label={m.orders_customer()}
			options={choices.clients.map((c) => ({ value: String(c.id), label: c.name }))}
			placeholder={m.orders_customer()}
		/>
	{/if}
	<TextField field={fields.title} label={m.quotations_name()} value={offer?.title} />
	<div class="grid grid-cols-2 gap-3">
		<TextField
			field={fields.expires}
			type="date"
			label={m.quotations_expires()}
			value={(offer && !offer.expired ? offer.expires : currentDay().add({ days: 30 })).toString()}
		/>
		<NumberField
			field={fields.discount}
			label={m.quotations_discount()}
			value={offer?.discount ?? 0}
			min={0}
			max={100}
		/>
	</div>
	{#each lines.rows as line, i (line.key)}
		{const f = $derived(fields.lines[i])}
		<fieldset class="flex flex-col gap-3 rounded-lg border p-3">
			<legend class="px-1 text-sm font-medium"
				>{m.quotations_line({ n: formatNumber(i + 1) })}</legend
			>
			<SelectField
				field={f.kind}
				label={m.quotations_kind()}
				options={types}
				value={line.kind}
				onvalue={(value) => pickKind(line, value as Line["kind"])}
			/>
			{#if line.kind === "material"}
				<SelectField
					field={f.materialId}
					label={m.quotations_catalog()}
					options={materials}
					placeholder={m.quotations_catalog()}
					value={line.materialId}
					onvalue={(value) => pickMaterial(line, value)}
				/>
			{:else}<input {...f.materialId.as("hidden", "")} />{/if}
			<TextField
				field={f.description}
				label={m.orders_field_description()}
				value={line.description}
				onvalue={(value) => (line.description = value)}
			/>
			<div class="grid grid-cols-3 gap-2">
				<NumberField
					field={f.quantity}
					label={m.quotations_quantity()}
					min={0.01}
					step={0.01}
					value={line.quantity}
					onvalue={(value) => (line.quantity = value)}
				/>
				<NumberField
					field={f.unitPrice}
					label={m.quotations_price()}
					min={0}
					step={0.01}
					value={line.unitPrice}
					onvalue={(value) => (line.unitPrice = value)}
				/>
				<NumberField
					field={f.vat}
					label={m.quotations_vat()}
					min={0}
					max={100}
					value={line.vat}
					onvalue={(value) => (line.vat = value)}
				/>
			</div>
			<div class="flex items-center justify-between gap-2">
				<CheckboxField
					field={f.optional}
					label={m.quotations_optional()}
					checked={line.optional}
					onvalue={(value) => (line.optional = value)}
				/>
				{#if lines.rows.length > 1}<Button
						type="button"
						variant="ghost"
						onclick={() => lines.remove(i)}>{m.quotations_remove()}</Button
					>{/if}
			</div>
		</fieldset>
	{/each}
	<Button
		type="button"
		variant="outline"
		disabled={lines.rows.length >= 50}
		onclick={() => lines.add(newLineRow())}>{m.quotations_add()}</Button
	>
</Field.FieldGroup>
