<!--
	@component
	The settings page's cards, for managers: the tenant's own statuses, its automations, and what
	those last did.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";

	import { formatDateTime } from "#lib/i18n/index.ts";
	import { OrderLink } from "#lib/orders/components.ts";

	import { automationLabels } from "../labels.ts";
	import AutomationDialog from "./automation-dialog.svelte";
	import AutomationRow from "./automation-row.svelte";
	import { getAutomationSettings } from "./settings.remote.ts";
	import StatusDialog from "./status-dialog.svelte";
	import StatusRow from "./status-row.svelte";

	const { statuses, automations, runs } = $derived(await getAutomationSettings());
	const tones = { queued: "info", done: "success", failed: "danger" } as const;

	let addingStatus = $state(false);
	let addingAutomation = $state(false);
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.automations_statuses()}</Card.Title>
		<Card.Description>{m.automations_statuses_description()}</Card.Description>
		<Card.Action>
			<Button variant="outline" size="sm" onclick={() => (addingStatus = true)}>
				<PlusIcon data-icon="inline-start" />
				{m.automations_status_new()}
			</Button>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		{#if statuses.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{m.automations_status()}</Table.Head>
						<Table.Head>{m.automations_used_by()}</Table.Head>
						<Table.Head><span class="sr-only">{m.automations_actions()}</span></Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each statuses as status, i (status.id)}
						<StatusRow {status} first={i === 0} last={i === statuses.length - 1} />
					{/each}
				</Table.Body>
			</Table.Root>
		{:else}
			<p class="text-sm text-muted-foreground">{m.automations_statuses_none()}</p>
		{/if}
	</Card.Content>
</Card.Root>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.automations_automations()}</Card.Title>
		<Card.Description>{m.automations_automations_description()}</Card.Description>
		<Card.Action>
			<Button variant="outline" size="sm" onclick={() => (addingAutomation = true)}>
				<PlusIcon data-icon="inline-start" />
				{m.automations_new()}
			</Button>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		{#if automations.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{m.automations_field_name()}</Table.Head>
						<Table.Head>{m.automations_field_when()}</Table.Head>
						<Table.Head>{m.automations_field_does()}</Table.Head>
						<Table.Head>{m.automations_field_enabled()}</Table.Head>
						<Table.Head><span class="sr-only">{m.automations_actions()}</span></Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each automations as automation (automation.id)}
						<AutomationRow {automation} {statuses} />
					{/each}
				</Table.Body>
			</Table.Root>
		{:else}
			<p class="text-sm text-muted-foreground">{m.automations_none()}</p>
		{/if}
	</Card.Content>
</Card.Root>

{#if runs.length}
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.automations_runs()}</Card.Title>
		</Card.Header>
		<Card.Content>
			<ul class="flex flex-col divide-y text-sm" data-automation-runs>
				{#each runs as run (run.id)}
					<li class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
						<Badge variant={tones[run.state]}>
							{automationLabels.label("runState", run.state)}
						</Badge>
						<OrderLink number={run.number} />
						<span>{run.name}</span>
						<span class="text-muted-foreground tabular-nums">{formatDateTime(run.at)}</span>
						{#if run.problem}<p class="w-full text-destructive">{run.problem}</p>{/if}
					</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
{/if}

<StatusDialog bind:open={addingStatus} />
<AutomationDialog {statuses} bind:open={addingAutomation} />
