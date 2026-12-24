<!--
	@component
	One of the tenant's automations on the settings page: when, what, and whether it's on, with
	buttons to edit and delete it.
-->
<script lang="ts">
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import { formatOnOff } from "#lib/i18n/index.ts";

	import AutomationDialog from "./automation-dialog.svelte";
	import { deleteAutomation, type getAutomationSettings } from "./settings.remote.ts";
	import { doesText, whenText } from "./when.ts";

	type Settings = Awaited<ReturnType<typeof getAutomationSettings>>;

	let {
		automation,
		customers,
		statuses,
	}: {
		automation: Settings["automations"][number];
		customers: Settings["customers"];
		statuses: Settings["statuses"];
	} = $props();

	let editing = $state(false);
	let deleting = $state(false);
	const { name } = $derived(automation);
</script>

<Table.Row data-automation={name}>
	<Table.Cell class="font-medium whitespace-normal">{name}</Table.Cell>
	<Table.Cell class="whitespace-normal">{whenText(automation, statuses)}</Table.Cell>
	<Table.Cell class="whitespace-normal">{doesText(automation, statuses)}</Table.Cell>
	<Table.Cell>
		<Badge variant={automation.enabled ? "success" : "neutral"}>
			{formatOnOff(automation.enabled)}
		</Badge>
	</Table.Cell>
	<Table.Cell>
		<div class="flex items-center justify-end gap-1">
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

		<AutomationDialog {customers} {automation} {statuses} bind:open={editing} />
		<ConfirmDialog
			form={deleteAutomation.for(String(automation.id))}
			hidden={{ id: String(automation.id) }}
			title={m.automations_delete({ name })}
			description={m.automations_delete_description()}
			confirmLabel={m.common_delete()}
			destructive
			undoable={(result) => ({ done: m.automations_deleted(), undo: result?.undo })}
			bind:open={deleting}
		/>
	</Table.Cell>
</Table.Row>
