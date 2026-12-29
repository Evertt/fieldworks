<script lang="ts">
	import { visitSuggestions } from "#lib/portal/visit-edits.svelte.ts";
	import type { VisitSuggestions } from "#lib/portal/visit-suggestions.svelte.ts";

	import { formatQuantity } from "../display.ts";
	import { fitsUnit, type MaterialUnit, roundQuantity } from "../model.ts";

	interface Line {
		id: string;
		materialId: string;
		locationId: string;
		quantity: number;
	}

	let {
		part,
		materials,
		rows,
		place,
		defaultPlace,
		add,
		change,
	}: {
		part: VisitSuggestions["used"][number];
		materials: { id: number; sku: string; name: string; unit: MaterialUnit }[];
		rows: (Line & { key: string })[];
		place: (id: string) => string;
		defaultPlace: (id: string) => string;
		add: (line: Line) => void;
		change: (key: string, quantity: number) => void;
	} = $props();

	const suggestions = visitSuggestions();
	let selected = $state("");
	let target = $state("");
	const options = $derived(
		materials.filter(
			(material) =>
				part.candidateIds.includes(String(material.id)) &&
				(part.unit === null || part.unit === material.unit),
		),
	);
	const id = $derived(part.candidateIds.length === 1 ? part.candidateIds[0] : selected);
	const material = $derived(options.find((item) => String(item.id) === id));
	const matches = $derived(rows.filter((item) => item.materialId === id));
	const row = $derived(
		matches.length === 1 ? matches[0] : matches.find((item) => item.key === target),
	);
	const total = $derived(roundQuantity(matches.reduce((sum, item) => sum + item.quantity, 0)));
	const quantity = $derived(part.quantity ?? 0);

	function apply(amount: number) {
		if (!material || !suggestions.take(part, true)) return;
		if (row) change(row.key, amount);
		else if (!matches.length)
			add({ id: "", materialId: id, quantity: amount, locationId: defaultPlace(id) });
	}
</script>

{#if options.length}
	<section class="flex flex-col gap-2 rounded-lg border p-3 wrap-anywhere" data-private>
		<p class="text-sm text-muted-foreground">“{part.evidence}”</p>
		{#if part.candidateIds.length > 1}
			<NativeSelect.Root
				aria-label={m.materials_portal_choose()}
				class="h-12 w-full"
				bind:value={selected}
			>
				<NativeSelect.Option value="">{m.materials_portal_choose()}</NativeSelect.Option>
				{#each options as option (option.id)}
					<NativeSelect.Option value={String(option.id)}
						>{option.name} · {option.sku}</NativeSelect.Option
					>
				{/each}
			</NativeSelect.Root>
		{/if}
		{#if material && quantity > 0 && fitsUnit(quantity, material.unit)}
			{const unit = $derived(material.unit)}
			{const amount = $derived(formatQuantity(quantity, unit))}
			<p class="font-medium">{material.name} · {material.sku}</p>
			{#if matches.length}
				<p>
					{m.materials_portal_current({
						amount: formatQuantity(total, unit),
					})}{matches.length === 1 ? " · " + place(matches[0].locationId) : ""}
				</p>
				{#if matches.length > 1}
					<NativeSelect.Root
						aria-label={m.materials_place_from()}
						class="h-12 w-full"
						bind:value={target}
					>
						<NativeSelect.Option value="">{m.materials_place_from()}</NativeSelect.Option>
						{#each matches as item (item.key)}
							<NativeSelect.Option value={item.key}
								>{place(item.locationId)} · {formatQuantity(
									item.quantity,
									unit,
								)}</NativeSelect.Option
							>
						{/each}
					</NativeSelect.Root>
				{/if}
				{#if row}
					{const adjusted = $derived(roundQuantity(row.quantity + quantity - total))}
					{#if total !== quantity && adjusted > 0}
						<Button
							type="button"
							class="min-h-12"
							variant="outline"
							onclick={() => apply(adjusted)}
						>
							{m.materials_portal_set({ amount })}
						</Button>
					{/if}
					<Button
						type="button"
						class="h-auto min-h-12 whitespace-normal"
						variant="outline"
						onclick={() => apply(roundQuantity(row.quantity + quantity))}
					>
						{m.materials_portal_more_used({
							amount,
							total: formatQuantity(roundQuantity(total + quantity), unit),
						})}
					</Button>
				{/if}
			{:else}
				<Button
					type="button"
					class="h-auto min-h-12 whitespace-normal"
					variant="outline"
					onclick={() => apply(quantity)}
				>
					{m.materials_portal_use({ amount, place: place(defaultPlace(id)) })}
				</Button>
			{/if}
		{/if}
		<Button
			type="button"
			variant="ghost"
			class="min-h-12"
			onclick={() => suggestions.take(part, false)}
		>
			{m.materials_portal_keep()}
		</Button>
	</section>
{/if}
