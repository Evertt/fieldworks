<!--
	@component
	A component on its unit's card: its name, number and article, its latest condition, status and
	advice, how many points check it; buttons to move it up or down, and a menu to edit it, record its
	condition or remove it.
-->
<script lang="ts">
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import GaugeIcon from "@lucide/svelte/icons/gauge";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import MoveButtons from "#lib/components/form/move-buttons.svelte";

	import { moveComponent, removeComponent } from "../components.remote.ts";
	import type { Concern, UnitStatus } from "../model.ts";
	import ScoreBadge from "../ui/score-badge.svelte";
	import StatusBadge from "../ui/status-badge.svelte";

	let {
		part,
		first,
		last,
		onedit,
		onrecord,
	}: {
		part: {
			id: number;
			number: string;
			name: string;
			article: { sku: string; name: string } | null;
			score: number | null;
			band: string;
			advice: string | null;
			status: UnitStatus;
			concern: Concern;
			checkpointIds: number[];
		};
		/** Whether it's the unit's first component, so it can't move up. */
		first: boolean;
		/** Whether it's the last, so it can't move down. */
		last: boolean;
		onedit: () => void;
		onrecord: () => void;
	} = $props();

	let removing = $state(false);
	const remove = $derived(removeComponent.for(String(part.id)));
	const details = $derived(
		[
			part.number,
			part.article && m.condition_component_article({ sku: part.article.sku }),
			m.condition_component_points({ count: part.checkpointIds.length }),
		]
			.filter(Boolean)
			.join(" · "),
	);
</script>

<li class="flex flex-col gap-2 py-3 first:pt-0 last:pb-0" data-component={part.number}>
	<div class="flex items-start justify-between gap-2">
		<div class="flex min-w-0 flex-col">
			<span class="truncate font-medium">{part.name}</span>
			<span class="truncate text-xs text-muted-foreground">{details}</span>
		</div>
		<div class="flex shrink-0 items-center gap-1">
			<MoveButtons
				form={(direction) => moveComponent.for(`${part.id}-${direction}`)}
				hidden={{ id: String(part.id) }}
				{first}
				{last}
				up={m.condition_component_move_up({ name: part.name, number: part.number })}
				down={m.condition_component_move_down({ name: part.name, number: part.number })}
			/>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-sm"
							aria-label={m.condition_component_actions({ name: part.name })}
						>
							<EllipsisIcon />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="min-w-44">
					<DropdownMenu.Item onclick={onrecord}>
						<GaugeIcon />{m.condition_record()}
					</DropdownMenu.Item>
					<DropdownMenu.Item onclick={onedit}>
						<PencilIcon />{m.common_edit()}
					</DropdownMenu.Item>
					<DropdownMenu.Separator />
					<DropdownMenu.Item variant="destructive" onclick={() => (removing = true)}>
						<Trash2Icon />{m.condition_component_remove()}
					</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	</div>
	<div class="flex flex-wrap items-center justify-between gap-2">
		<ScoreBadge score={part.score} />
		<StatusBadge status={part.status} concern={part.concern} />
	</div>
	{#if part.advice}
		<p class="text-sm text-muted-foreground" data-advice>{part.advice}</p>
	{/if}

	<ConfirmDialog
		form={remove}
		hidden={{ id: String(part.id) }}
		title={m.condition_component_remove_title({ name: part.name })}
		description={m.condition_component_remove_description()}
		confirmLabel={m.condition_component_remove()}
		destructive
		done={m.condition_component_removed_toast()}
		bind:open={removing}
	/>
</li>
