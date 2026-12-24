<script lang="ts">
	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import DeleteDialog from "#lib/components/form/delete-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import MoneyField from "#lib/components/form/money-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatCents } from "#lib/i18n/index.ts";

	import { savePurchase, getPurchases, deletePurchase } from "./purchases.remote.ts";
	let { number }: { number: string } = $props();
	const data = $derived(await getPurchases(number));
	type Purchase = Awaited<ReturnType<typeof getPurchases>>["purchases"][number];
	refreshOnRecordChange(
		() => ({ type: "order", id: data.id }),
		() => getPurchases(number).refresh(),
	);
</script>

{#snippet dialog(row?: Purchase)}
	{@const form = savePurchase.for(row ? String(row.id) : "add-" + number)}
	{@const title = row ? m.orders_purchase_edit() : m.orders_purchase_add()}
	<FormDialog
		{form}
		{title}
		description={m.orders_purchase_note()}
		hidden={{ number, id: row ? String(row.id) : "" }}
		reset
	>
		{#snippet trigger(props)}<Button {...props} variant="outline" size="sm"
				>{row ? m.common_edit() : title}</Button
			>{/snippet}
		<Field.FieldGroup>
			<TextField
				field={form.fields.reference}
				label={m.orders_purchase_reference()}
				value={row?.reference}
			/>
			<TextField
				field={form.fields.supplier}
				label={m.orders_purchase_supplier()}
				value={row?.supplier}
			/>
			<MoneyField
				field={form.fields.amount}
				label={m.orders_purchase_amount()}
				cents={row?.amount}
			/>
		</Field.FieldGroup>
	</FormDialog>
{/snippet}
<Card.Root class="print:hidden">
	<Card.Header
		><Card.Title>{m.orders_purchase_title()} · {formatCents(data.total)}</Card.Title>
		<Card.Description>{m.orders_purchase_note()}</Card.Description></Card.Header
	>
	<Card.Content class="space-y-3">
		{#each data.purchases as item (item.id)}
			<div class="flex flex-wrap items-center gap-2 text-sm">
				<span class="mr-auto">{item.reference} · {item.supplier}</span><strong
					>{formatCents(item.amount)}</strong
				>
				{@render dialog(item)}
				<DeleteDialog
					form={deletePurchase.for(String(item.id))}
					id={String(item.id)}
					title={m.orders_purchase_remove({ reference: item.reference })}
					description={item.supplier}
				/>
			</div>
		{/each}
		{@render dialog()}
	</Card.Content>
</Card.Root>
