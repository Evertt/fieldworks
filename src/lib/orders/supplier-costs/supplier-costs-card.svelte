<script lang="ts">
	import { onMount } from "svelte";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import DeleteDialog from "#lib/components/form/delete-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import MoneyField from "#lib/components/form/money-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatCents } from "#lib/i18n/index.ts";

	import {
		saveSupplierCost,
		getSupplierCosts,
		deleteSupplierCost,
	} from "./supplier-costs.remote.ts";
	let {
		number,
		adding = false,
	}: {
		number: string;
		/** Opens the dialog for a new cost at once. */
		adding?: boolean;
	} = $props();
	const data = $derived(await getSupplierCosts(number));
	type SupplierCost = Awaited<ReturnType<typeof getSupplierCosts>>["costs"][number];
	refreshOnRecordChange(
		() => ({ type: "order", id: data.id }),
		() => getSupplierCosts(number).refresh(),
	);

	/** The dialog of a cost not there yet. */
	const shown = new ShownRecord((): SupplierCost | undefined => undefined);
	onMount(() => {
		if (adding) shown.open = true;
	});
</script>

{#snippet dialog(shown: ShownRecord<SupplierCost | undefined>)}
	{@const row = shown.record}
	{@const form = saveSupplierCost.for(shown.key)}
	{@const title = row ? m.orders_supplier_cost_edit() : m.orders_supplier_cost_add()}
	<FormDialog
		bind:open={shown.open}
		{form}
		{title}
		description={m.orders_supplier_cost_note()}
		hidden={{ version: shown.version, number, id: row ? String(row.id) : "" }}
		reset
	>
		{#snippet trigger(props)}<Button {...props} variant="outline" size="sm"
				>{row ? m.common_edit() : title}</Button
			>{/snippet}
		<Field.FieldGroup>
			<TextField
				field={form.fields.reference}
				label={m.orders_supplier_cost_reference()}
				value={row?.reference}
			/>
			<TextField
				field={form.fields.supplier}
				label={m.orders_supplier_cost_supplier()}
				value={row?.supplier}
			/>
			<MoneyField
				field={form.fields.amount}
				label={m.orders_supplier_cost_amount()}
				cents={row?.amount}
			/>
		</Field.FieldGroup>
	</FormDialog>
{/snippet}
<Card.Root class="print:hidden">
	<Card.Header
		><Card.Title>{m.orders_supplier_cost_title()} · {formatCents(data.total)}</Card.Title>
		<Card.Description>{m.orders_supplier_cost_note()}</Card.Description></Card.Header
	>
	<Card.Content class="space-y-3">
		{#each data.costs as item (item.id)}
			{@const shown = new ShownRecord((): SupplierCost | undefined => item)}
			<div class="flex flex-wrap items-center gap-2 text-sm">
				<span class="mr-auto">{item.reference} · {item.supplier}</span><strong
					>{formatCents(item.amount)}</strong
				>
				{@render dialog(shown)}
				<DeleteDialog
					form={deleteSupplierCost.for(String(item.id))}
					id={String(item.id)}
					title={m.orders_supplier_cost_remove({ reference: item.reference })}
					description={item.supplier}
				/>
			</div>
		{/each}
		{@render dialog(shown)}
	</Card.Content>
</Card.Root>
