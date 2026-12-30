<!--
	@component
	The checklists on an engineer's page of one of their orders (`portal.order`): a card per unit
	that has one, filled in while the job is in progress. The order is completed only once every one
	of them is: once a checklist's status changes, it tells the page (`changed()`), whose refusal to
	complete the order may be outdated by it.
-->
<script lang="ts">
	import { watch } from "runed";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import type { FollowUpDraft } from "#lib/shells/engineer/extensions.ts";
	import { signedRows, watchSignedWork } from "#lib/shells/engineer/visit-edits.svelte.ts";

	import FieldChecklist from "../../engineer/checklist.svelte";
	import { getFieldChecklists } from "../../engineer/checklists.remote.ts";

	let {
		number,
		id,
		changed,
		onfollowup,
	}: {
		number: string;
		id: number;
		changed: () => void;
		onfollowup?: (draft: FollowUpDraft) => void;
	} = $props();

	const data = $derived(await getFieldChecklists(number));
	// A checklist completed (here or in another tab), and the order's units changed.
	refreshOnRecordChange(
		() => ({ type: "order", id }),
		() => getFieldChecklists(number).refresh(),
	);

	const statuses = $derived(
		JSON.stringify(signedRows(data.checklists, (item) => [item.id, item.unit.id, item.status])),
	);
	watch(
		() => statuses,
		() => changed(),
		{ lazy: true },
	);
	watchSignedWork(m.portal_inspection_changed, () => statuses);
</script>

{#if data.checklists.length}
	<section
		class="flex flex-col gap-3"
		aria-label={m.checklists_portal_title()}
		data-field-checklists
	>
		<div class="flex flex-col gap-1">
			<h2 class="text-lg font-semibold tracking-tight">{m.checklists_portal_title()}</h2>
			<p class="text-sm text-muted-foreground">
				{data.canChange ? m.checklists_portal_work() : m.checklists_portal_done()}
			</p>
		</div>
		{#each data.checklists as checklist (checklist.id)}
			<!-- Anew when it's completed, so it shows what's on record. -->
			{#key checklist.status}
				<FieldChecklist {checklist} {onfollowup} canChange={data.canChange} />
			{/key}
		{/each}
	</section>
{/if}
