<script lang="ts">
	import { provideVisitEdits, visitSuggestions } from "#lib/shells/engineer/visit-edits.svelte.ts";
	import { provideVisitProgress } from "#lib/shells/engineer/visit-progress.svelte.ts";
	import FieldChecklist from "#modules/checklists/engineer/checklist.svelte";

	provideVisitProgress();
	provideVisitEdits(
		() => {},
		() => {},
	);
	const suggestions = visitSuggestions();
	suggestions.offer({
		parts: [],
		followUp: [],
		findings: [
			{ unitId: "17", text: "Worn seal", evidence: "the seal is worn" },
			{ unitId: "18", text: "Loose bolt", evidence: "a loose bolt" },
			{ unitId: null, text: "Unsure", evidence: "unsure" },
		],
	});
</script>

<svelte:boundary>
	<FieldChecklist
		canChange
		checklist={{
			id: 30,
			name: "Door",
			norm: null,
			kind: "inspection",
			status: "draft",
			remarks: null,
			completedAt: null,
			engineer: null,
			office: null,
			order: { number: "ORD-101" },
			unit: {
				id: 17,
				name: "Door",
				manufacturer: "",
				model: "",
				serialNumber: "D-17",
				location: null,
			},
			results: [{ id: 42, group: "Door", text: "Lower seal", result: null, remark: null }],
		}}
	/>
	{#snippet pending()}{/snippet}
</svelte:boundary>
