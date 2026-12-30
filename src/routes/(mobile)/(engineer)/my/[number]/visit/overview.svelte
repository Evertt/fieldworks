<!-- The job, the people working on it and who to contact at the customer's. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import CameraIcon from "@lucide/svelte/icons/camera";
	import HistoryIcon from "@lucide/svelte/icons/history";
	import PhoneIcon from "@lucide/svelte/icons/phone";

	import DetailItem from "#lib/components/detail-item.svelte";
	import { SiteCard } from "#lib/customers/components.ts";
	import { isOpenOrder } from "#lib/models.ts";
	import { JobCard, JobDetails } from "#lib/orders/components.ts";
	import type { fieldActions } from "#lib/orders/index.ts";
	import ContactButtons from "#lib/shells/contact-buttons.svelte";
	import { getPhotoFocus } from "#lib/shells/engineer/photo-focus.ts";

	import type { getMyOrder } from "../../engineer.remote.ts";
	import TravelSetting from "../../travel-setting.svelte";
	import { jobContact } from "../../work.ts";
	import Arrival from "../arrival.svelte";
	import VisitActions from "./actions.svelte";

	let {
		data,
		arrival,
		snapshots,
		actions,
		completeHref,
	}: {
		data: Awaited<ReturnType<typeof getMyOrder>>;
		/** The briefing, for the engineer it was made for. */
		arrival: Awaited<ReturnType<typeof getMyOrder>>["arrival"] | null;
		/** Whether setting out and starting may each take a travel location. */
		snapshots: boolean;
		actions: ReturnType<typeof fieldActions>;
		completeHref: string;
	} = $props();

	const order = $derived(data.order);
	const customer = $derived(order.customer);
	const contact = $derived(arrival?.contact ?? jobContact(order));
	const focus = getPhotoFocus();
</script>

{#if __MOBILE_BACKEND__}
	<ContactButtons phone={contact.phone} email={contact.email} text />
{/if}

{#if snapshots && (actions.depart || actions.start || actions.work)}<TravelSetting />{/if}
<VisitActions orderId={order.id} {actions} {completeHref} {snapshots} />

<JobCard
	{order}
	href={(unit) =>
		resolve("/(mobile)/(engineer)/my/equipment/[serial]", { serial: unit.serialNumber })}
>
	{#snippet action(unit)}
		{#if focus.enabled}
			<Button
				href={focus.href}
				variant="outline"
				size="icon-lg"
				aria-label={m.orders_photo_for({ source: unit.serialNumber })}
				onclick={() => focus.choose(unit.id)}><CameraIcon /></Button
			>
		{/if}
	{/snippet}
	{#snippet briefing()}
		{#if arrival}<Arrival {arrival} number={order.number} />{/if}
	{/snippet}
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
