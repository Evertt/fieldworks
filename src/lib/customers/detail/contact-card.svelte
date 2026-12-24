<!--
	@component
	A customer's contact on their page: who to ask for, how to reach them, where the customer is and
	since when.
-->
<script lang="ts">
	import DetailItem from "#lib/components/detail-item.svelte";
	import { formatNumber, formatDate } from "#lib/i18n/index.ts";

	import { countryName } from "../countries.ts";
	import type { getCustomer } from "../customers.remote.ts";

	let {
		customer,
	}: {
		customer: Pick<
			Awaited<ReturnType<typeof getCustomer>>["customer"],
			| "code"
			| "contactName"
			| "manager"
			| "email"
			| "phone"
			| "city"
			| "country"
			| "createdAt"
			| "mobile"
			| "standardMinutes"
			| "productsWithoutTax"
			| "remarks"
			| "externalId"
			| "maintenanceContract"
		>;
	} = $props();
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.customers_column_contact()}</Card.Title>
		<Card.Description>{customer.code}</Card.Description>
	</Card.Header>
	<Card.Content>
		<!-- One column for the contact details, so email addresses don't wrap. -->
		<dl class="grid gap-4">
			<DetailItem label={m.customers_field_contact_name()} value={customer.contactName} />
			<DetailItem
				label={m.customers_field_email()}
				value={customer.email}
				href={`mailto:${customer.email}`}
			/>
			<DetailItem
				label={m.customers_field_phone()}
				value={customer.phone}
				href={`tel:${customer.phone}`}
			/>
			<DetailItem
				label={m.customers_column_location()}
				value={`${customer.city}, ${countryName(customer.country)}`}
			/>
			<DetailItem
				label={m.customers_manager()}
				value={customer.manager?.name ?? m.customers_manager_none()}
			/>
			<DetailItem label={m.customers_column_since()} value={formatDate(customer.createdAt)} />
			{#if customer.mobile}<DetailItem
					label={m.customers_mobile()}
					value={customer.mobile}
					href={`tel:${customer.mobile}`}
				/>{/if}
			{#if customer.externalId}<DetailItem
					label={m.customers_external_id()}
					value={customer.externalId}
				/>{/if}
			{#if customer.standardMinutes != null}<DetailItem
					label={m.customers_standard_minutes()}
					value={formatNumber(customer.standardMinutes)}
				/>{/if}
			{#if customer.productsWithoutTax}<DetailItem
					label={m.customers_products_without_tax()}
					value={m.activity_value_yes()}
				/>{/if}
			{#if customer.maintenanceContract}<DetailItem label={m.customers_maintenance_contract()}
					><span class="whitespace-pre-line">{customer.maintenanceContract}</span></DetailItem
				>{/if}
			{#if customer.remarks}<DetailItem label={m.customers_remarks()}
					><span class="whitespace-pre-line">{customer.remarks}</span></DetailItem
				>{/if}
		</dl>
		{#if customer.standardMinutes != null || customer.productsWithoutTax || customer.maintenanceContract}
			<p class="mt-4 text-sm text-muted-foreground">{m.customers_information_only()}</p>
		{/if}
	</Card.Content>
</Card.Root>
