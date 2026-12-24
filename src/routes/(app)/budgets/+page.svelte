<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import { canManage } from "#lib/auth/can-manage.ts";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import DetailItem from "#lib/components/detail-item.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import MoneyField from "#lib/components/form/money-field.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import { getBudget, saveBudget } from "#lib/customers/remotes.ts";
	import { currentDay } from "#lib/dates.ts";
	import { EquipmentLink } from "#lib/equipment/components.ts";
	import { formatCents, formatNumber } from "#lib/i18n/index.ts";
	import { yearBounds } from "#lib/schema.ts";

	let year = $state(currentDay().year);
	const scope = $derived({ year, code: page.url.searchParams.get("customer") });
	const data = $derived(await getBudget(scope));
	const form = $derived(saveBudget.for(JSON.stringify([data.owner?.id, year])));
	const customerLink = $derived(
		data.owner
			? {
					label: data.owner.name,
					href: resolve("/(app)/customers/[code]", { code: data.owner.code }),
				}
			: null,
	);
	refreshOnActivity(() => getBudget(scope).refresh());
</script>

<PageHeader
	title={m.customers_budget_title()}
	description={data.owner?.name ?? m.customers_budget_scope()}
	breadcrumbs={[
		{ label: m.customers_title(), href: resolve("/(app)/customers") },
		...(customerLink ? [customerLink] : []),
		{ label: m.customers_budget_title() },
	]}
>
	{#snippet actions()}
		<Button variant="outline" disabled={year <= yearBounds.min} onclick={() => year--}
			>{year - 1}</Button
		>
		<strong>{year}</strong>
		<Button variant="outline" disabled={year >= yearBounds.max} onclick={() => year++}
			>{year + 1}</Button
		>
		{#if await canManage()}
			{#key form}
				<FormDialog
					{form}
					title={m.customers_budget_edit()}
					description={`${data.owner?.name ?? m.customers_budget_scope()} · ${year}`}
					hidden={{ year: String(year), customerId: String(data.owner?.id ?? "") }}
					done={m.customers_budget_saved()}
				>
					{#snippet trigger(props)}<Button {...props}>{m.customers_budget_edit()}</Button>{/snippet}
					<Field.FieldGroup>
						<MoneyField
							field={form.fields.amount}
							label={m.customers_budget_limit()}
							description={m.customers_budget_limit_hint()}
							cents={data.amount}
						/>
						<MoneyField
							field={form.fields.maintenance}
							label={m.customers_budget_extra()}
							description={m.customers_budget_extra_hint()}
							cents={data.maintenance}
						/>
					</Field.FieldGroup>
				</FormDialog>
			{/key}
		{/if}
	{/snippet}
</PageHeader>

<Card.Root>
	<Card.Header>
		<Card.Description>{m.customers_budget_total()}</Card.Description>
		<Card.Title class="text-3xl tabular-nums">{formatCents(data.total)}</Card.Title>
		<p
			class={[
				"text-sm font-medium",
				data.remaining !== null && data.remaining < 0 && "text-destructive",
			]}
		>
			{data.remaining === null
				? m.customers_budget_unset()
				: data.remaining < 0
					? m.customers_budget_over({ amount: formatCents(-data.remaining) })
					: m.customers_budget_remaining({ amount: formatCents(data.remaining) })}
		</p>
	</Card.Header>
	<Card.Content class="space-y-5">
		<dl class="grid grid-cols-2 gap-4 tabular-nums md:grid-cols-3">
			<DetailItem
				label={m.customers_budget_limit()}
				value={data.amount === null ? null : formatCents(data.amount)}
			/>
			<DetailItem label={m.customers_budget_contracts()} value={formatCents(data.contracts)} />
			<DetailItem label={m.customers_budget_extra()} value={formatCents(data.maintenance)} />
			{#if data.other}<DetailItem
					label={m.customers_budget_other_customers()}
					value={formatCents(data.other)}
				/>{/if}
			<DetailItem
				label={m.customers_budget_replacements()}
				value={formatCents(data.replacements.cost)}
			/>
			<DetailItem label={m.customers_budget_completed()} value={formatCents(data.completed)} />
			<DetailItem label={m.customers_budget_planned()} value={formatCents(data.planned)} />
		</dl>
		<p class="text-sm text-muted-foreground">{m.customers_budget_help()}</p>
		{#if data.replacements.unknown}
			<p class="text-sm font-medium">
				{m.customers_budget_unpriced({ count: formatNumber(data.replacements.unknown) })}
			</p>
		{/if}
	</Card.Content>
</Card.Root>

{#if data.replacements.due.length}
	<Card.Root>
		<Card.Header><Card.Title>{m.customers_budget_replacements()}</Card.Title></Card.Header>
		<Card.Content>
			<Table.Root>
				<Table.Header
					><Table.Row>
						<Table.Head>{m.equipment_column_unit()}</Table.Head>
						<Table.Head class="text-right">{m.customers_budget_repeat()}</Table.Head>
						<Table.Head class="text-right">{m.customers_budget_total()}</Table.Head>
					</Table.Row></Table.Header
				>
				<Table.Body>
					{#each data.replacements.due as unit (unit.id)}
						<Table.Row>
							<Table.Cell><EquipmentLink serialNumber={unit.serial} /> · {unit.model}</Table.Cell>
							<Table.Cell class="text-right tabular-nums">{formatNumber(unit.count)}</Table.Cell>
							<Table.Cell class="text-right tabular-nums"
								>{unit.amount === null
									? m.customers_budget_missing()
									: formatCents(unit.amount)}</Table.Cell
							>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
{/if}
