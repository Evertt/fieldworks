<script lang="ts">
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";

	import DepotDialog from "./depot-dialog.svelte";
	import { deleteDepot, getDepotSettings } from "./depots.remote.ts";

	const depots = $derived(await getDepotSettings());
	refreshOnActivity(() => getDepotSettings().refresh(), { types: ["depot"] });
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.settings_depots()}</Card.Title>
		<Card.Description>{m.settings_depots_description()}</Card.Description>
		<Card.Action><DepotDialog /></Card.Action>
	</Card.Header>
	{#if depots.length}
		<Card.Content class="divide-y">
			{#each depots as depot (depot.id)}
				<div class="flex items-center gap-1 py-2 first:pt-0 last:pb-0">
					<div class="min-w-0 flex-1 text-sm wrap-anywhere">
						<p class="font-medium">{depot.name}</p>
						<p class="text-muted-foreground">{depot.address}</p>
					</div>
					<DepotDialog {depot} />
					<ConfirmDialog
						form={deleteDepot.for(String(depot.id))}
						hidden={{ id: String(depot.id) }}
						title={m.settings_depot_delete_title({ name: depot.name })}
						description={m.settings_depot_delete_description()}
						confirmLabel={m.common_delete()}
						destructive
						undoable={(result) => ({ done: m.settings_depot_deleted(), undo: result?.undo })}
					>
						{#snippet trigger(props)}
							<Button
								{...props}
								variant="ghost"
								size="icon-sm"
								aria-label={m.settings_depot_delete({ name: depot.name })}
							>
								<Trash2Icon />
							</Button>
						{/snippet}
					</ConfirmDialog>
				</div>
			{/each}
		</Card.Content>
	{/if}
</Card.Root>
