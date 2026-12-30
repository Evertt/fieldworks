<script lang="ts">
	import { untrack } from "svelte";

	import { provideVisitEdits, visitSuggestions } from "#lib/shells/engineer/visit-edits.svelte.ts";
	import FieldMaterialsForm from "#modules/materials/engineer/materials-form.svelte";

	let {
		materialIds = ["4"],
		lines,
		quantity = 2,
	}: {
		materialIds?: string[];
		quantity?: number;
		lines: {
			id: number;
			materialId: number;
			locationId: number | null;
			place: string | null;
			quantity: number;
		}[];
	} = $props();

	const first = provideVisitEdits(
		() => {},
		() => {},
	);
	const suggestions = visitSuggestions();
	function offer() {
		const part = {
			action: "used" as const,
			candidateIds: materialIds,
			evidence: "two rollers",
			quantity,
			unit: null,
		};
		suggestions.offer({
			findings: [],
			followUp: [],
			parts: [part, { ...part }, { ...part, action: "bring", evidence: "next visit" }],
		});
	}
	untrack(offer);
</script>

<svelte:boundary>
	<FieldMaterialsForm orderId={12} {lines} onoutside={() => {}} />
	{#snippet pending()}{/snippet}
</svelte:boundary>
<button type="button" onclick={offer}>Repeat</button>
{#if first()}<p>Pending</p>{/if}
