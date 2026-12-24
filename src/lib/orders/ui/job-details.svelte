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
	}: {
		order: Contact & {
			customerReference: string | null;
			purchaseNumber: string | null;
			planningRemarks: string | null;
			customerRemarks: string | null;
			customer: { contactName: string; phone: string; email: string };
		};
		site?: Contact & { name: string };
	} = $props();
	const phone = $derived(order.contactPhone ?? site?.contactPhone ?? order.customer.phone);
	const email = $derived(order.contactEmail ?? site?.contactEmail ?? order.customer.email);
</script>

<Card.Root>
	<Card.Header><Card.Title>{m.orders_job_details()}</Card.Title></Card.Header>
	<Card.Content>
		<dl class="grid gap-4 sm:grid-cols-2">
			{#if order.customerReference}<DetailItem
					label={m.orders_customer_reference()}
					value={order.customerReference}
				/>{/if}
			{#if order.purchaseNumber}<DetailItem
					label={m.orders_purchase_number()}
					value={order.purchaseNumber}
				/>{/if}
			{#if site}<DetailItem label={m.orders_site()} value={site.name} />{/if}
			<DetailItem
				label={m.orders_job_contact()}
				value={order.contactName ?? site?.contactName ?? order.customer.contactName}
			/>
			<DetailItem label={m.customers_field_phone()} value={phone} href={`tel:${phone}`} />
			<DetailItem label={m.customers_field_email()} value={email} href={`mailto:${email}`} />
			{#if order.planningRemarks}<DetailItem label={m.orders_planning_remarks()}
					><span class="whitespace-pre-line">{order.planningRemarks}</span></DetailItem
				>{/if}
			{#if order.customerRemarks}<DetailItem label={m.orders_customer_remarks()}
					><span class="whitespace-pre-line">{order.customerRemarks}</span></DetailItem
				>{/if}
		</dl>
	</Card.Content>
</Card.Root>
