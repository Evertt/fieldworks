<!--
	@component
	The points of a checklist template on its page, numbered, under their groups' headings: for
	managers to add, edit, move and delete them, and to move a group past the one next to it.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";

	import MoveButtons from "#lib/components/form/move-buttons.svelte";

	import PointDialog from "../form/point-dialog.svelte";
	import { groupPoints } from "../model.ts";
	import { shiftGroup } from "../templates.remote.ts";
	import PointRow from "./point-row.svelte";

	type Point = { id: number; group: string; text: string; position: number };

	let {
		templateId,
		points,
		canChange,
	}: {
		templateId: number;
		/** In their order. */
		points: Point[];
		/** Whether the user may change them (a manager, and the template isn't retired). */
		canChange: boolean;
	} = $props();

	const groups = $derived(groupPoints(points));
	const numbers = $derived(new Map(points.map((point, i) => [point.id, i + 1])));

	let dialog = $state<{ open: boolean; point?: Point; group?: string }>({ open: false });
	function add(group?: string) {
		dialog = { open: true, group };
	}
	const edit = (point: Point) => (dialog = { open: true, point });
</script>

<Card.Root data-checklist-points>
	<Card.Header>
		<Card.Title>{m.checklists_points_title()}</Card.Title>
		<Card.Description>{m.checklists_count_points({ count: points.length })}</Card.Description>
		{#if canChange}
			<Card.Action>
				<Button variant="outline" size="sm" onclick={() => add()}>
					<PlusIcon data-icon="inline-start" />
					{m.checklists_add_point()}
				</Button>
			</Card.Action>
		{/if}
	</Card.Header>
	<Card.Content class="flex flex-col gap-6">
		{#each groups as { group, points: items }, index (group)}
			<section class="flex flex-col gap-1" data-group={group}>
				<div class="flex items-center gap-2 border-b pb-1">
					<h3 class="flex-1 text-sm font-semibold">
						{#if group}{group}{:else}<span class="text-muted-foreground"
								>{m.checklists_no_group()}</span
							>{/if}
					</h3>
					{#if canChange}
						{#if groups.length > 1}
							<MoveButtons
								form={(direction) => shiftGroup.for(`${group}-${direction}`)}
								hidden={{ templateId: String(templateId), group }}
								first={index === 0}
								last={index === groups.length - 1}
								up={m.checklists_group_move_up({ group: group || m.checklists_no_group() })}
								down={m.checklists_group_move_down({ group: group || m.checklists_no_group() })}
							/>
						{/if}
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={m.checklists_add_point_to({ group: group || m.checklists_no_group() })}
							title={m.checklists_add_point_to({ group: group || m.checklists_no_group() })}
							onclick={() => add(group)}
						>
							<PlusIcon />
						</Button>
					{/if}
				</div>
				<ul class="flex flex-col">
					{#each items as point (point.id)}
						<PointRow
							{point}
							number={numbers.get(point.id)!}
							first={point.id === points[0].id}
							last={point.id === points.at(-1)!.id}
							{canChange}
							onedit={() => edit(point)}
						/>
					{/each}
				</ul>
			</section>
		{:else}
			<Empty.Root class="p-6">
				<Empty.Header>
					<Empty.Title>{m.checklists_points_empty_title()}</Empty.Title>
					<Empty.Description>{m.checklists_points_empty_description()}</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{/each}
	</Card.Content>
</Card.Root>

{#if canChange}
	<PointDialog
		{templateId}
		groups={groups.map((g) => g.group)}
		point={dialog.point}
		group={dialog.group}
		bind:open={dialog.open}
	/>
{/if}
