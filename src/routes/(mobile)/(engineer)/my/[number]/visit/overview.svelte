<!-- The job, the people working on it and who to contact at the customer's. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import HistoryIcon from "@lucide/svelte/icons/history";
	import PhoneIcon from "@lucide/svelte/icons/phone";

	import DetailItem from "#lib/components/detail-item.svelte";
	import { SiteCard } from "#lib/customers/components.ts";
	import { isOpenOrder } from "#lib/models.ts";
	import { JobCard, JobDetails } from "#lib/orders/components.ts";
	import type { fieldActions } from "#lib/orders/index.ts";
	import ContactButtons from "#lib/shells/contact-buttons.svelte";

	import type { getMyOrder } from "../../engineer.remote.ts";
	import VisitActions from "./actions.svelte";

	let {
		data,
		actions,
		completeHref,
	}: {
		data: Awaited<ReturnType<typeof getMyOrder>>;
		actions: ReturnType<typeof fieldActions>;
		completeHref: string;
	} = $props();

	const order = $derived(data.order);
	const customer = $derived(order.customer);
	/** Who to call about the job: the order's own contact, or the customer's. */
	const contact = $derived({
		name: order.contactName ?? customer.contactName,
		phone: order.contactPhone ?? customer.phone,
		email: order.contactEmail ?? customer.email,
	});
</script>

{#if __MOBILE_BACKEND__}
	<ContactButtons phone={contact.phone} email={contact.email} text />
{/if}

<VisitActions orderId={order.id} {actions} {completeHref} />

<JobCard
	{order}
	href={(unit) =>
		resolve("/(mobile)/(engineer)/my/equipment/[serial]", { serial: unit.serialNumber })}
>
	{#snippet empty()}
		<dl class="grid grid-cols-2 gap-4">
			<DetailItem label={m.portal_equipment()} value={m.portal_new_installation()} />
		</dl>
	{/snippet}
</JobCard>

{#if data.colleagues.length}
	<Card.Root data-colleagues>
		<Card.Header>
			<Card.Title>{m.portal_colleagues()}</Card.Title>
		</Card.Header>
		<Card.Content class="flex flex-col gap-2">
			{#each data.colleagues as colleague (colleague.id)}
				<div class="flex items-center justify-between gap-3">
					<span>{colleague.name}</span>
					<Button
						href={`tel:${colleague.phone}`}
						variant="outline"
						size="icon-lg"
						aria-label={m.portal_call_colleague({ name: colleague.name })}
					>
						<PhoneIcon />
					</Button>
				</div>
			{/each}
		</Card.Content>
	</Card.Root>
{/if}

<JobDetails {order} />
{#each data.sites as site (site.id)}
	<SiteCard {site} title={m.portal_site()} directions />
{/each}

<Card.Root>
	<Card.Header>
		<Card.Title>{m.portal_customer()}</Card.Title>
		<Card.Description>{customer.city}</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		<dl class="grid grid-cols-2 gap-4">
			<DetailItem label={m.portal_contact()} value={contact.name} />
			<DetailItem label={m.portal_city()} value={customer.city} />
		</dl>
		{#if !__MOBILE_BACKEND__}
			<ContactButtons phone={contact.phone} email={contact.email} text />
		{/if}
		<p class="text-sm text-muted-foreground tabular-nums">{contact.phone}</p>
		{#if isOpenOrder(order.status)}<Button
				href={resolve("/(mobile)/(engineer)/my/[number]/earlier", { number: order.number })}
				variant="outline"
				size="lg"
				class="h-12"
			>
				<HistoryIcon data-icon="inline-start" />
				{m.portal_earlier()}
			</Button>{/if}
	</Card.Content>
</Card.Root>
