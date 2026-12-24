<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { kinds, type Line } from "./model.ts";
	import { type getQuotations, saveQuotation } from "./quotations.remote.ts";
	type Office = Awaited<ReturnType<typeof getQuotations>>;
	let {
		data,
		offer: latest,
	}: { data: Pick<Office, "clients" | "catalog">; offer?: Office["items"][number] } = $props();
	const shown = new ShownRecord(() => latest);
	const offer = $derived(shown.record);
	const title = $derived(
		!offer ? m.quotations_new() : offer.state === "draft" ? m.common_edit() : m.quotations_revise(),
	);
	// A form of its own per version: what was typed on an older one never goes in as a newer.
	const form = $derived(saveQuotation.for(offer ? `${offer.id}-${offer.logVersion}` : "new"));
	const fields = $derived(form.fields);
	let next = 0;
	function row(line?: Line) {
		return { key: next++, kind: line?.kind ?? "labour", line };
	}
	let lines = $derived(offer?.lines.map(row) ?? [row()]);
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
		data.catalog.map((item) => ({ value: String(item.id), label: item.sku + " · " + item.name })),
	);
	function pick(value: string, i: number) {
		const item = data.catalog.find((m) => String(m.id) === value);
		if (item) {
			fields.lines[i].description.set(item.name);
			fields.lines[i].unitPrice.set(item.price / 100);
		}
	}
</script>

<FormDialog
	bind:open={shown.open}
	{title}
	{form}
	hidden={{
		previous: offer ? String(offer.id) : "",
		version: String(offer?.logVersion ?? 0),
	}}
	description={offer && offer.state !== "draft" ? m.quotations_revision_hint() : undefined}
	done={m.quotations_saved()}
	class="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
	ondone={() => {
		if (!offer) lines = [row()];
	}}
	reset
>
	{#snippet trigger(props)}<Button {...props} variant={offer ? "outline" : "default"}
			>{title}</Button
		>{/snippet}
	<Field.FieldGroup>
		{#if offer}<input {...fields.customerId.as("hidden", String(offer.customerId))} />{:else}
			<SelectField
				field={fields.customerId}
				label={m.orders_customer()}
				options={data.clients.map((c) => ({ value: String(c.id), label: c.name }))}
				placeholder={m.orders_customer()}
			/>
		{/if}
		<TextField field={fields.title} label={m.quotations_name()} value={offer?.title} />
		<div class="grid grid-cols-2 gap-3">
			<TextField
				field={fields.expires}
				type="date"
				label={m.quotations_expires()}
				value={(offer && !offer.expired
					? offer.expires
					: currentDay().add({ days: 30 })
				).toString()}
			/>
			<NumberField
				field={fields.discount}
				label={m.quotations_discount()}
				value={offer?.discount ?? 0}
				min={0}
				max={100}
			/>
		</div>
		{#each lines as entry, i (entry.key)}
			{@const f = fields.lines[i]}
			{@const line = entry.line}
			<fieldset class="flex flex-col gap-3 rounded-lg border p-3">
				<legend class="px-1 text-sm font-medium"
					>{m.quotations_line({ n: formatNumber(i + 1) })}</legend
				>
				<SelectField
					field={f.kind}
					label={m.quotations_kind()}
					options={types}
					value={entry.kind}
					onchange={(value) =>
						(lines = lines.map((r) =>
							r.key === entry.key ? { ...r, kind: value as Line["kind"] } : r,
						))}
				/>
				{#if entry.kind === "material"}
					<SelectField
						field={f.materialId}
						label={m.quotations_catalog()}
						options={materials}
						placeholder={m.quotations_catalog()}
						value={line?.materialId ? String(line.materialId) : ""}
						onchange={(value) => pick(value, i)}
					/>
				{:else}<input {...f.materialId.as("hidden", "")} />{/if}
				<TextField
					field={f.description}
					label={m.orders_field_description()}
					value={line?.description}
				/>
				<div class="grid grid-cols-3 gap-2">
					<NumberField
						field={f.quantity}
						label={m.quotations_quantity()}
						min={0.01}
						step={0.01}
						value={line?.quantity ?? 1}
					/>
					<NumberField
						field={f.unitPrice}
						label={m.quotations_price()}
						min={0}
						step={0.01}
						value={line ? line.unitPrice / 100 : entry.kind === "labour" ? 85 : 0}
					/>
					<NumberField
						field={f.vat}
						label={m.quotations_vat()}
						min={0}
						max={100}
						value={line?.vat ?? 21}
					/>
				</div>
				<div class="flex items-center justify-between gap-2">
					<CheckboxField
						field={f.optional}
						label={m.quotations_optional()}
						checked={line?.optional}
					/>
					{#if lines.length > 1}<Button
							type="button"
							variant="ghost"
							onclick={() => (lines = lines.filter((x) => x.key !== entry.key))}
							>{m.quotations_remove()}</Button
						>{/if}
				</div>
			</fieldset>
		{/each}
		<Button
			type="button"
			variant="outline"
			disabled={lines.length >= 50}
			onclick={() => (lines = [...lines, row()])}>{m.quotations_add()}</Button
		>
	</Field.FieldGroup>
</FormDialog>
