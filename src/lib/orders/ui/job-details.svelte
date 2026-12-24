<!--
	@component
	What an order says besides its work: the customer's reference and purchase number, and the remarks
	for who plans and does it. With `contact`, who to ask for: the order's own contact, else the
	`site`'s, else the customer's. Nothing for an order that says none of it.
-->
<script lang="ts">
	import DetailItem from "#lib/components/detail-item.svelte";

	type Contact = {
		contactName: string | null;
		contactPhone: string | null;
		contactEmail: string | null;
	};
	let {
		order,
		site,
		contact = false,
	}: {
		order: Contact & {
			customerReference: string | null;
			purchaseNumber: string | null;
			planningRemarks: string | null;
			customerRemarks: string | null;
			customer: { contactName: string; phone: string; email: string };
		};
		site?: Contact & { name: string };
		contact?: boolean;
	} = $props();

	const phone = $derived(order.contactPhone ?? site?.contactPhone ?? order.customer.phone);
	const email = $derived(order.contactEmail ?? site?.contactEmail ?? order.customer.email);
	const remarks = $derived([
		{ label: m.orders_planning_remarks(), value: order.planningRemarks },
		{ label: m.orders_customer_remarks(), value: order.customerRemarks },
	]);
	const says = $derived(
		order.customerReference || order.purchaseNumber || remarks.some(({ value }) => value),
	);
</script>

{#if contact || says}
	<Card.Root>
		<Card.Header><Card.Title>{m.orders_job_details()}</Card.Title></Card.Header>
		<Card.Content>
			<dl class="grid gap-4 sm:grid-cols-2">
				{#if order.customerReference}
					<DetailItem label={m.orders_customer_reference()} value={order.customerReference} />
				{/if}
				{#if order.purchaseNumber}
					<DetailItem label={m.orders_purchase_number()} value={order.purchaseNumber} />
				{/if}
				{#if site}<DetailItem label={m.orders_site()} value={site.name} />{/if}
				{#if contact}
					<DetailItem
						label={m.orders_job_contact()}
						value={order.contactName ?? site?.contactName ?? order.customer.contactName}
					/>
					<DetailItem label={m.customers_field_phone()} value={phone} href={`tel:${phone}`} />
					<DetailItem label={m.customers_field_email()} value={email} href={`mailto:${email}`} />
				{/if}
				{#each remarks as { label, value } (label)}
					{#if value}
						<DetailItem {label}><span class="whitespace-pre-line">{value}</span></DetailItem>
					{/if}
				{/each}
			</dl>
		</Card.Content>
	</Card.Root>
{/if}
