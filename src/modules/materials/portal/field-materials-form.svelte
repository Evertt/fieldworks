<!--
	@component
	The materials used on a job, in the engineer portal: add, change or remove lines and save them,
	which takes them from (or returns them to) stock like the office's order form does.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import { toast } from "svelte-sonner";

	import { lineItems, withoutValue } from "#lib/components/form/line-items.svelte.ts";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import { label } from "#lib/i18n/index.ts";

	import { formatQuantity } from "../display.ts";
	import { materialLabels } from "../labels.ts";
	import { quantityStep } from "../model.ts";
	import {
		getMyPlaces,
		getUsableMaterials,
		saveFieldMaterials as saveMaterials,
	} from "./field-materials.remote.ts";

	let {
		orderId,
		lines: saved,
	}: {
		orderId: number;
		lines: {
			id: number;
			materialId: number;
			quantity: number;
			locationId: number | null;
			place: string | null;
		}[];
	} = $props();

	const [materials, places] = $derived(await Promise.all([getUsableMaterials(), getMyPlaces()]));
	/** What a place has of a material, to show beside its name. */
	const inPlace = (placeId: string, materialId: string) =>
		places
			.find(({ id }) => String(id) === placeId)
			?.stock.find((row) => String(row.materialId) === materialId)?.quantity ?? 0;
	/** What's in their own van, which comes first in the list, and the rest. */
	const inVan = $derived(
		new Set(places[0]?.theirs ? places[0].stock.map(({ materialId }) => materialId) : []),
	);
	const theirs = $derived(materials.filter(({ id }) => inVan.has(id)));
	const others = $derived(materials.filter(({ id }) => !inVan.has(id)));
	/** The places a line can come from: theirs, and a colleague's van that's on it already. */
	const placesFor = (placeId: string) => {
		const kept = saved.find((line) => String(line.locationId) === placeId);
		return kept?.locationId && !places.some(({ id }) => id === kept.locationId)
			? [...places, { id: kept.locationId, name: kept.place ?? "" }]
			: places;
	};
	const units = $derived(
		new Map(materials.map((material) => [String(material.id), material.unit])),
	);

	const lines = lineItems(() =>
		saved.map((line) => ({
			id: String(line.id),
			materialId: String(line.materialId),
			quantity: line.quantity,
			locationId: line.locationId ? String(line.locationId) : "",
		})),
	);

	const fields = $derived(saveMaterials.fields);
</script>

{#snippet option(material: (typeof materials)[number])}
	<NativeSelect.Option value={String(material.id)}>
		{material.name} ({material.sku})
	</NativeSelect.Option>
{/snippet}

<form
	{...saveMaterials.enhance(async ({ submit }) => {
		if (await submitted(submit)) toast.success(m.materials_portal_saved());
	})}
	class="flex flex-col gap-4"
>
	<input {...saveMaterials.fields.id.as("hidden", String(orderId))} />
	{#each lines.rows as line, index (line.key)}
		{@const lineFields = fields.lines[index]}
		{@const unit = units.get(line.materialId)}
		<div class="flex flex-col gap-2 rounded-lg border p-3" data-line>
			<input {...lineFields.id.as("hidden", line.id)} />
			<NativeSelect.Root
				class="h-11 w-full"
				aria-label={m.materials_portal_material()}
				{...withoutValue(lineFields.materialId.as("select"))}
				value={line.materialId}
				onchange={(event) => {
					line.materialId = event.currentTarget.value;
					// From their van if it's there, which they can change.
					line.locationId = String(
						places.find(({ id }) => inPlace(String(id), line.materialId) > 0)?.id ?? "",
					);
				}}
			>
				<NativeSelect.Option value="">{m.materials_portal_choose()}</NativeSelect.Option>
				{#if theirs.length}
					<NativeSelect.OptGroup label={places[0].name}>
						{#each theirs as material (material.id)}
							{@render option(material)}
						{/each}
					</NativeSelect.OptGroup>
					<NativeSelect.OptGroup label={m.materials_portal_other()}>
						{#each others as material (material.id)}
							{@render option(material)}
						{/each}
					</NativeSelect.OptGroup>
				{:else}
					{#each materials as material (material.id)}
						{@render option(material)}
					{/each}
				{/if}
			</NativeSelect.Root>
			{#if places.length || line.locationId}
				<NativeSelect.Root
					class="h-11 w-full"
					aria-label={m.materials_place_from()}
					{...withoutValue(lineFields.locationId.as("select"))}
					value={line.locationId}
					onchange={(event) => (line.locationId = event.currentTarget.value)}
				>
					<NativeSelect.Option value="">{m.materials_warehouse()}</NativeSelect.Option>
					{#each placesFor(line.locationId) as place (place.id)}
						<NativeSelect.Option value={String(place.id)}>
							{place.name}{unit && "stock" in place
								? ` (${formatQuantity(inPlace(String(place.id), line.materialId), unit)})`
								: ""}
						</NativeSelect.Option>
					{/each}
				</NativeSelect.Root>
			{/if}
			<div class="flex items-center gap-2">
				<InputGroup.Root class="h-11 flex-1">
					<InputGroup.Input
						aria-label={m.materials_portal_quantity()}
						inputmode="decimal"
						min={quantityStep(unit ?? "m")}
						step={quantityStep(unit ?? "m")}
						class="tabular-nums"
						{...withoutValue(lineFields.quantity.as("number"))}
						value={line.quantity}
						oninput={(event) => (line.quantity = Number(event.currentTarget.value))}
					/>
					<InputGroup.Addon align="inline-end">
						<InputGroup.Text
							>{unit ? materialLabels.label("materialUnitSymbol", unit) : ""}</InputGroup.Text
						>
					</InputGroup.Addon>
				</InputGroup.Root>
				<Button
					type="button"
					variant="outline"
					size="icon-lg"
					aria-label={m.materials_portal_remove()}
					onclick={() => lines.remove(index)}
				>
					<Trash2Icon />
				</Button>
			</div>
			<Field.FieldError errors={lineFields.allIssues()} />
		</div>
	{:else}
		<p class="text-sm text-muted-foreground">{m.materials_portal_none_yet()}</p>
	{/each}
	<Field.FieldError errors={saveMaterials.fields.issues()} />
	<div class="grid grid-cols-2 gap-2">
		<Button
			type="button"
			variant="outline"
			size="lg"
			onclick={() => lines.add({ id: "", materialId: "", quantity: 1, locationId: "" })}
		>
			<PlusIcon data-icon="inline-start" />
			{m.materials_portal_add()}
		</Button>
		<SubmitButton size="lg" pending={saveMaterials.pending}>
			{m.materials_portal_save()}
		</SubmitButton>
	</div>
</form>
