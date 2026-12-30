<!--
	@component
	The materials used on a job, in the engineer portal: add, change or remove lines and save them,
	which takes them from (or returns them to) stock like the office's order form does.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import { watch } from "runed";
	import { onDestroy, tick, untrack } from "svelte";
	import { toast } from "svelte-sonner";

	import { lineItems, withoutValue } from "#lib/components/form/line-items.svelte.ts";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { label } from "#lib/i18n/index.ts";
	import { visitForm, visitSuggestions } from "#lib/shells/engineer/visit-edits.svelte.ts";

	import { formatQuantity } from "../display.ts";
	import { materialLabels } from "../labels.ts";
	import { lineSnapshot } from "../line-snapshot.ts";
	import { quantityStep } from "../model.ts";
	import MaterialPicker from "./material-picker.svelte";
	import {
		checkFieldMaterials,
		getMyPlaces,
		getUsableMaterials,
		saveFieldMaterials as saveMaterials,
	} from "./materials.remote.ts";
	import SuggestedMaterial from "./suggested-material.svelte";

	let {
		orderId,
		lines: saved,
		onoutside,
	}: {
		orderId: number;
		lines: {
			id: number;
			materialId: number;
			quantity: number;
			locationId: number | null;
			place: string | null;
		}[];
		/** They looked for a part that isn't in the catalogue, by this name (empty: none typed). */
		onoutside: (name: string) => void;
	} = $props();

	const [materials, places] = $derived(await Promise.all([getUsableMaterials(), getMyPlaces()]));
	/** What a place has of a material, to show beside its name. */
	const inPlace = (placeId: string, materialId: string) =>
		places
			.find(({ id }) => String(id) === placeId)
			?.stock.find((row) => String(row.materialId) === materialId)?.quantity ?? 0;
	/** Their own van and what's in it, which comes first in the list. */
	const van = $derived(
		places[0]?.theirs
			? { name: places[0].name, holds: new Set(places[0].stock.map((row) => row.materialId)) }
			: undefined,
	);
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

	const suggestions = visitSuggestions();
	const choices = $derived(
		suggestions.used
			.map((part) => ({
				part,
				options: materials.filter(
					(material) =>
						part.candidateIds.includes(String(material.id)) &&
						(part.unit === null || part.unit === material.unit),
				),
			}))
			.filter(({ options }) => options.length),
	);
	let active = true;
	onDestroy(() => {
		active = false;
	});
	const defaultPlace = (id: string) =>
		String(places.find((place) => inPlace(String(place.id), id) > 0)?.id ?? "");
	let original = $state.raw(untrack(() => saved));
	const baseline = $derived(lineSnapshot(original));
	const lines = lineItems(() =>
		original.map((line) => ({
			id: String(line.id),
			materialId: String(line.materialId),
			quantity: line.quantity,
			locationId: line.locationId ? String(line.locationId) : "",
		})),
	);

	const fields = $derived(saveMaterials.fields);
	// Opening a search adds a blank row. It doesn't mean a part was used.
	const chosen = $derived(lines.rows.filter((row) => row.materialId));
	const dirty = $derived(
		chosen.length !== original.length ||
			chosen.some((row, i) => {
				const was = original[i];
				return (
					row.id !== String(was.id) ||
					row.materialId !== String(was.materialId) ||
					row.quantity !== was.quantity ||
					row.locationId !== String(was.locationId ?? "")
				);
			}),
	);
	// A suggestion still waiting for a choice is not a change the engineer can save.
	const awaitingChoice = $derived(!dirty && choices.length > 0);
	let refused = $state(false);
	function restart() {
		refused = false;
		original = saved;
		lines.restart();
		suggestions.finishMaterials(false);
	}

	const latest = $derived(lineSnapshot(saved));
	const conflict = $derived((baseline !== latest && dirty) || refused);

	// Even a successful save can be followed by edits before the response reaches the phone.
	let sent: typeof lines.rows = [];
	function reconcile(accepted: boolean) {
		if (!active) return;
		if (accepted) suggestions.finishMaterials(true);
		if (
			sent.length !== saved.length ||
			sent.some((row, i) => {
				const stored = saved[i];
				return (
					row.materialId !== String(stored.materialId) ||
					row.quantity !== stored.quantity ||
					row.locationId !== String(stored.locationId ?? "")
				);
			})
		)
			return;
		original = saved;
		if (!accepted) suggestions.finishMaterials(true);
		for (const row of lines.rows) {
			const index = sent.findIndex((item) => item.key === row.key);
			if (index !== -1) row.id = String(saved[index].id);
		}
	}

	const edit = visitForm({
		label: m.materials_portal_title,
		detail: () =>
			chosen.length
				? chosen
						.map((line) => {
							const material = materials.find((item) => String(item.id) === line.materialId);
							const place = placesFor(line.locationId).find(
								(item) => String(item.id) === line.locationId,
							);
							if (!material) return m.materials_portal_work();
							return [
								formatQuantity(line.quantity, material.unit),
								material.name,
								place?.name ?? m.materials_warehouse(),
							].join(" · ");
						})
						.join("\n")
				: m.materials_portal_none_yet(),
		dirty: () => dirty,
		pending: () => saveMaterials.pending,
		canSave: () => !conflict && chosen.length === lines.rows.length,
		checkSaved: async () => {
			await checkFieldMaterials(String(orderId));
			await tick();
			reconcile(false);
		},
		discard: restart,
	});
	watch.pre(
		() => baseline !== latest && !dirty && !saveMaterials.pending && !edit.uncertain(),
		(reload) => {
			if (reload) restart();
		},
		{ lazy: true },
	);
</script>

<form
	{@attach edit.register}
	{...saveMaterials.enhance(async ({ submit }) => {
		if (awaitingChoice || conflict || saveMaterials.pending > 1 || edit.uncertain()) return;
		sent = $state.snapshot(lines.rows);
		if (await edit.save(submit)) {
			await tick();
			reconcile(true);
			toast.success(m.materials_portal_saved());
		} else if (fields.baseline.issues()?.length) refused = true;
	})}
	class="flex flex-col gap-4"
>
	<input {...saveMaterials.fields.id.as("hidden", String(orderId))} />
	<input {...fields.baseline.as("hidden", baseline)} />
	{#if conflict && !edit.uncertain() && !saveMaterials.pending}
		<p role="alert">{m.materials_portal_conflict()}</p>
		<Button
			type="button"
			variant="outline"
			class="min-h-12"
			onclick={async () => {
				const before = JSON.stringify(lines.rows);
				if (await ran(checkFieldMaterials(String(orderId)))) {
					await tick();
					if (active && before === JSON.stringify(lines.rows)) restart();
				}
			}}>{m.materials_portal_reload()}</Button
		>
	{:else if !saveMaterials.pending && !edit.uncertain()}
		{#each choices as { part, options } (part)}
			<SuggestedMaterial
				{part}
				{options}
				rows={chosen}
				{defaultPlace}
				place={(id) =>
					placesFor(id).find((item) => String(item.id) === id)?.name ?? m.materials_warehouse()}
				add={(row) => lines.add(row)}
				change={(key, quantity) => {
					const line = chosen.find((item) => item.key === key);
					if (line) line.quantity = quantity;
				}}
			/>
		{/each}
	{/if}
	{#each lines.rows as line, index (line.key)}
		{const lineFields = $derived(fields.lines[index])}
		{const unit = $derived(units.get(line.materialId))}
		<div class="flex flex-col gap-2 rounded-lg border p-3" data-line>
			<input {...lineFields.id.as("hidden", line.id)} />
			<MaterialPicker
				{orderId}
				field={lineFields.materialId}
				value={line.materialId}
				{materials}
				{van}
				onchoose={(id, scanned) => {
					// A second scan on this line keeps the chosen quantity and place.
					if (scanned) {
						const input = document.getElementById(`quantity-${line.key}`);
						input?.focus();
						if (input instanceof HTMLInputElement) input.select();
					}
					// The one it has: where it's taken from stays too.
					if (id === line.materialId) return;
					line.materialId = id;
					// From their van if it's there, which they can change.
					line.locationId = defaultPlace(id);
				}}
				onoutside={(name) => {
					// The line was only there to look it up.
					if (!line.materialId) lines.remove(index);
					onoutside(name);
				}}
			/>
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
						id={`quantity-${line.key}`}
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
			<Field.FieldError errors={dirty ? lineFields.allIssues() : undefined} />
		</div>
	{:else}
		{#if !choices.length}
			<p class="text-sm text-muted-foreground">{m.materials_portal_none_yet()}</p>
		{/if}
	{/each}
	<Field.FieldError errors={dirty ? saveMaterials.fields.issues() : undefined} />
	<div class="flex flex-wrap gap-2 [&>button]:grow">
		<Button
			type="button"
			variant="outline"
			size="lg"
			class="h-auto min-h-12 whitespace-normal"
			onclick={() => lines.add({ id: "", materialId: "", quantity: 1, locationId: "" })}
		>
			<PlusIcon data-icon="inline-start" />
			{m.materials_portal_add()}
		</Button>
		{#if edit.uncertain()}
			<Button
				type="button"
				size="lg"
				class="h-auto min-h-12 whitespace-normal"
				disabled={edit.checking}
				onclick={edit.checkSaved}
			>
				{m.common_check_saved()}
			</Button>
		{:else if !awaitingChoice}
			<SubmitButton
				size="lg"
				class="h-auto min-h-12 whitespace-normal"
				pending={saveMaterials.pending}
				disabled={!!conflict}
			>
				{m.materials_portal_save()}
			</SubmitButton>
		{/if}
	</div>
</form>
