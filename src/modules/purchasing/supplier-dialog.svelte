<!--
	@component
	Adds a supplier, or edits one (`supplier`).
-->
<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import { type getSuppliers, storeSupplier } from "./purchasing.remote.ts";

	let { supplier: latest }: { supplier?: Awaited<ReturnType<typeof getSuppliers>>[number] } =
		$props();

	const shown = new ShownRecord(() => latest);
	const supplier = $derived(shown.record);
	const form = $derived(storeSupplier.for(shown.key));
	const fields = $derived(form.fields);
</script>

<FormDialog
	bind:open={shown.open}
	{form}
	title={supplier
		? m.purchasing_supplier_edit({ name: supplier.name })
		: m.purchasing_supplier_new()}
	hidden={{
		version: shown.version,
		id: supplier ? String(supplier.id) : "",
	}}
	done={m.purchasing_supplier_saved()}
	reset={!supplier}
>
	{#snippet trigger(props)}
		<Button
			{...props}
			data-row-open={supplier && ""}
			variant={supplier ? "ghost" : "default"}
			size={supplier ? "sm" : "default"}
			aria-label={supplier && m.purchasing_supplier_edit({ name: supplier.name })}
		>
			{supplier ? m.purchasing_edit() : m.purchasing_supplier_new()}
		</Button>
	{/snippet}
	<Field.FieldGroup>
		<TextField field={fields.name} label={m.purchasing_supplier_name()} value={supplier?.name} />
		<TextField
			field={fields.contactName}
			label={m.purchasing_contact()}
			value={supplier?.contactName}
		/>
		<div class="grid gap-3 sm:grid-cols-2">
			<TextField
				field={fields.email}
				type="email"
				label={m.purchasing_email()}
				value={supplier?.email}
			/>
			<TextField
				field={fields.phone}
				type="tel"
				label={m.purchasing_phone()}
				value={supplier?.phone}
			/>
		</div>
		<TextField field={fields.address} label={m.purchasing_address()} value={supplier?.address} />
		<div class="grid grid-cols-[1fr_2fr] gap-3">
			<TextField
				field={fields.postalCode}
				label={m.purchasing_postal_code()}
				value={supplier?.postalCode}
			/>
			<TextField field={fields.city} label={m.purchasing_city()} value={supplier?.city} />
		</div>
		<TextField
			field={fields.remarks}
			label={m.purchasing_remarks()}
			value={supplier?.remarks}
			multiline
		/>
	</Field.FieldGroup>
</FormDialog>
