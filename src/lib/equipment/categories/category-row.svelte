<!--
	@component
	One of the tenant's equipment categories on the settings page: its name, specialty and how much
	equipment has it, with buttons to move it up or down the order and a menu to edit or delete it.
-->
<script lang="ts">
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import MoveButtons from "#lib/components/form/move-buttons.svelte";
	import { label } from "#lib/i18n/index.ts";
	import type { EngineerSpecialty } from "#lib/models.ts";

	import { deleteEquipmentCategory, moveEquipmentCategory } from "./categories.remote.ts";
	import CategoryDialog from "./category-dialog.svelte";

	let {
		category,
		first,
		last,
	}: {
		category: { id: number; name: string; specialty: EngineerSpecialty | null; unitCount: number };
		/** Whether it's first in the order, so it can't move up. */
		first: boolean;
		/** Whether it's last, so it can't move down. */
		last: boolean;
	} = $props();

	let editing = $state(false);
	let deleting = $state(false);
	const units = $derived(m.common_count_units({ count: category.unitCount }));
	const remove = $derived(deleteEquipmentCategory.for(String(category.id)));
</script>

<Table.Row data-category={category.name}>
	<Table.Cell class="font-medium">{category.name}</Table.Cell>
	<Table.Cell>
		{category.specialty ? label("engineerSpecialty", category.specialty) : "—"}
	</Table.Cell>
	<Table.Cell class="tabular-nums">{units}</Table.Cell>
	<Table.Cell>
		<div class="flex items-center justify-end gap-1">
			<MoveButtons
				form={(direction) => moveEquipmentCategory.for(`${category.id}-${direction}`)}
				hidden={{ id: String(category.id) }}
				{first}
				{last}
				up={m.equipment_category_move_up({ name: category.name })}
				down={m.equipment_category_move_down({ name: category.name })}
			/>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button
							{...props}
							variant="ghost"
							size="icon-sm"
							aria-label={m.equipment_category_actions({ name: category.name })}
						>
							<EllipsisIcon />
						</Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="min-w-40">
					<DropdownMenu.Item onclick={() => (editing = true)}>
						<PencilIcon />{m.common_edit()}
					</DropdownMenu.Item>
					<DropdownMenu.Separator />
					<DropdownMenu.Item variant="destructive" onclick={() => (deleting = true)}>
						<Trash2Icon />{m.common_delete()}
					</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>

		<CategoryDialog {category} bind:open={editing} />

		<!-- Refused while equipment has it. -->
		<ConfirmDialog
			form={remove}
			hidden={{ id: String(category.id) }}
			title={m.equipment_category_delete_title({ name: category.name })}
			description={m.equipment_category_delete_description()}
			confirmLabel={m.common_delete()}
			destructive
			undoable={(result) => ({ done: m.equipment_category_deleted(), undo: result?.undo })}
			bind:open={deleting}
		/>
	</Table.Cell>
</Table.Row>
