<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import { formatDate, formatNumber } from "#lib/i18n/index.ts";

	import { addOrganization, getInstallation } from "./organizations.remote.ts";

	const organizations = $derived(await getInstallation());
</script>

<PageHeader
	title={m.settings_organizations_title()}
	description={m.settings_organizations_description()}
>
	{#snippet actions()}
		<FormDialog
			form={addOrganization}
			title={m.settings_organizations_new()}
			description={m.settings_organizations_new_description()}
			submitLabel={m.settings_organizations_add()}
			done={(added) => m.settings_organizations_added({ email: added!.owner })}
		>
			{#snippet trigger(props)}
				<Button {...props}>
					<PlusIcon data-icon="inline-start" />
					{m.settings_organizations_new()}
				</Button>
			{/snippet}
			<TextField field={addOrganization.fields.name} label={m.settings_organizations_name()} />
			<TextField
				field={addOrganization.fields.owner}
				label={m.settings_organizations_owner()}
				type="email"
			/>
		</FormDialog>
	{/snippet}
</PageHeader>

<Card.Root class="py-0">
	<Table.Root>
		<Table.Header>
			<Table.Row>
				<Table.Head>{m.settings_organizations_name()}</Table.Head>
				<Table.Head class="text-right">{m.settings_organizations_members()}</Table.Head>
				<Table.Head class="text-right">{m.settings_organizations_orders()}</Table.Head>
				<Table.Head class="text-right">{m.settings_organizations_modules()}</Table.Head>
				<Table.Head>{m.settings_organizations_used()}</Table.Head>
				<Table.Head>{m.settings_organizations_created()}</Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each organizations as each (each.id)}
				<Table.Row data-organization={each.slug}>
					<Table.Cell>
						<span class="font-medium">{each.name}</span>
						<span class="block text-sm text-muted-foreground">{each.slug}</span>
					</Table.Cell>
					<Table.Cell class="text-right tabular-nums">{formatNumber(each.members)}</Table.Cell>
					<Table.Cell class="text-right tabular-nums">{formatNumber(each.orders)}</Table.Cell>
					<Table.Cell class="text-right tabular-nums">{formatNumber(each.modules)}</Table.Cell>
					<Table.Cell>{each.latestOrder ? formatDate(each.latestOrder) : "—"}</Table.Cell>
					<Table.Cell>{formatDate(each.createdAt)}</Table.Cell>
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
</Card.Root>
