<!--
	@component
	One of the tenant's own statuses on the settings page: how it looks and who uses it, with buttons
	to move it up or down the order, edit and delete it.
-->
<script lang="ts">
	import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
	import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";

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
	const moves = $derived([
		{
			direction: "up" as const,
			form: reorderStatus.for(`${status.id}-up`),
			label: m.automations_move_up({ name }),
			icon: ArrowUpIcon,
			disabled: first,
		},
		{
			direction: "down" as const,
			form: reorderStatus.for(`${status.id}-down`),
			label: m.automations_move_down({ name }),
			icon: ArrowDownIcon,
			disabled: last,
		},
	]);
</script>

<Table.Row data-status={status.name}>
	<Table.Cell><Badge variant={status.tone}>{status.name}</Badge></Table.Cell>
	<Table.Cell class="whitespace-normal">
		{status.active ? users : m.automations_status_off()}
	</Table.Cell>
	<Table.Cell>
		<div class="flex items-center justify-end gap-1">
			{#each moves as move (move.direction)}
				<form
					{...move.form.enhance(async ({ submit }) => {
						await submitted(submit);
					})}
				>
					<input {...move.form.fields.id.as("hidden", String(status.id))} />
					<input {...move.form.fields.direction.as("hidden", move.direction)} />
					<Button
						type="submit"
						variant="ghost"
						size="icon-sm"
						aria-label={move.label}
						title={move.label}
						disabled={move.disabled || !!move.form.pending}
					>
						<move.icon />
					</Button>
				</form>
			{/each}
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
