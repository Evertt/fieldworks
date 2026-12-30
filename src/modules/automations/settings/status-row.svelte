<!--
	@component
	One of the tenant's own statuses on the settings page: how it looks and who uses it, with buttons
	to move it up or down the order, edit and delete it.
-->
<script lang="ts">
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import MoveButtons from "#lib/components/form/move-buttons.svelte";

	import { deleteStatus, type getAutomationSettings, reorderStatus } from "./settings.remote.ts";
	import StatusDialog from "./status-dialog.svelte";

	let {
		status,
		first,
		last,
	}: {
		status: Awaited<ReturnType<typeof getAutomationSettings>>["statuses"][number];
		first: boolean;
		last: boolean;
	} = $props();

	let editing = $state(false);
	let deleting = $state(false);
	const users = $derived(
		[
			m.automations_office(),
			status.engineers && m.automations_engineers(),
			status.customers && m.automations_customers_see(),
		]
			.filter(Boolean)
			.join(", "),
	);
	const { name } = $derived(status);
</script>

<Table.Row data-status={status.name}>
	<Table.Cell><Badge variant={status.tone}>{status.name}</Badge></Table.Cell>
	<Table.Cell class="whitespace-normal">
		{status.active ? users : m.automations_status_off()}
	</Table.Cell>
	<Table.Cell>
		<div class="flex items-center justify-end gap-1">
			<MoveButtons
				form={(direction) => reorderStatus.for(`${status.id}-${direction}`)}
				hidden={{ id: String(status.id) }}
				{first}
				{last}
				up={m.automations_move_up({ name })}
				down={m.automations_move_down({ name })}
			/>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={m.automations_edit({ name })}
				onclick={() => (editing = true)}
			>
				<PencilIcon />
			</Button>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={m.automations_delete({ name })}
				onclick={() => (deleting = true)}
			>
				<Trash2Icon />
			</Button>
		</div>

		<StatusDialog {status} bind:open={editing} />
		<ConfirmDialog
			form={deleteStatus.for(String(status.id))}
			hidden={{ id: String(status.id) }}
			title={m.automations_delete({ name })}
			description={m.automations_status_delete_description()}
			confirmLabel={m.common_delete()}
			destructive
			undoable={(result) => ({ done: m.automations_deleted(), undo: result?.undo })}
			bind:open={deleting}
		/>
	</Table.Cell>
</Table.Row>
