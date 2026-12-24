<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import MailIcon from "@lucide/svelte/icons/mail";
	import MessageSquareIcon from "@lucide/svelte/icons/message-square";
	import NavigationIcon from "@lucide/svelte/icons/navigation";
	import PhoneIcon from "@lucide/svelte/icons/phone";
	import PlayIcon from "@lucide/svelte/icons/play";
	import TruckIcon from "@lucide/svelte/icons/truck";
	import { toast } from "svelte-sonner";

	import { ACCESS_REVOKED } from "#lib/activity/index.ts";
	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import {
		onAnyChange,
		onRecordChange,
		refreshOnRecordChange,
	} from "#lib/components/activity/change-feed.svelte.ts";
	import Callout from "#lib/components/callout.svelte";
	import DetailItem from "#lib/components/detail-item.svelte";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import { SiteCard } from "#lib/customers/components.ts";
	import { directionsTo } from "#lib/customers/index.ts";
	import { dayOf } from "#lib/dates.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatTime } from "#lib/i18n/index.ts";
	import {
		OrderDocuments,
		JobDetails,
		OrderPhotosCard,
		OrderThread,
		SignOff,
		TimeCard,
		TypeLabel,
		WorkUnits,
	} from "#lib/orders/components.ts";
	import {
		fieldActions,
		orderPriorityDisplay,
		orderStatusDisplay,
		plannedUntil,
	} from "#lib/orders/index.ts";
	import { order as orderParts } from "#lib/portal/extensions.ts";

	import FollowUp from "../follow-up.svelte";
	import { getMyOrder, setOut, startWork } from "../portal.remote.ts";
	import { dayLabel } from "../work.ts";
	import type { PageProps } from "./$types";
	import CompleteForm from "./complete-form.svelte";
	import NotesCard from "./notes-card.svelte";

	let { params }: PageProps = $props();

	const [data, me] = $derived(await Promise.all([getMyOrder(params.number), getCurrentUser()]));
	const order = $derived(data.order);
	const { customer } = $derived(data.order);
	/** Who to call about the job: the order's own contact, or the customer's. */
	const contact = $derived({
		name: order.contactName ?? customer.contactName,
		phone: order.contactPhone ?? customer.phone,
		email: order.contactEmail ?? customer.email,
	});
	const actions = $derived(fieldActions(order.status));

	// How often the modules' cards changed what the order may do (`changed()` of `portal.order`).
	let partsChanged = $state(0);

	/** The order was taken off the engineer: nothing more of it can be read, so nothing refreshes. */
	let revoked = false;

	// Live: the office rescheduling or changing the order, or its customer, shows without a reload.
	// A change that takes the order off the engineer refreshes nothing (it would be a 404 before the
	// notice below): `refreshOnRecordChange()` skips it.
	refreshOnRecordChange(
		() => ({ type: "order", id: order.id }),
		() => getMyOrder(params.number).refresh(),
	);
	refreshOnRecordChange(
		() => ({ type: "customer", id: order.customerId }),
		() => getMyOrder(params.number).refresh(),
	);
	// Its units and sites, as the work record found them (a unit added to the order is an order change).
	const followed = $derived(
		new Set([
			...order.units.map((unit) => `equipment/${unit.id}`),
			...data.sites.map((site) => `site/${site.id}`),
		]),
	);
	onAnyChange((change) => {
		if (!revoked && followed.has(`${change.type}/${change.id}`)) {
			void getMyOrder(params.number).refresh();
		}
	});

	// The one thing the feed tells of an order that stops being theirs: it was taken off them. The
	// page says so and leaves for the list, since it can read nothing more of the order.
	onRecordChange(
		() => ({ type: "order", id: order.id }),
		(change) => {
			if (change?.action !== ACCESS_REVOKED) return;
			revoked = true;
			toast.info(m.portal_order_access_revoked({ number: order.number }));
			void goto(resolve("/(field)/my"));
		},
	);
</script>

<svelte:head>
	<title>{m.portal_order_page_title({ number: order.number })}</title>
</svelte:head>

<div class="flex flex-col gap-3">
	<Button href={resolve("/(field)/my")} variant="ghost" size="sm" class="-ml-2 self-start">
		<ArrowLeftIcon data-icon="inline-start" />
		{m.portal_title()}
	</Button>
	<div class="flex flex-col gap-1">
		<span class="text-sm text-muted-foreground tabular-nums">{order.number}</span>
		<h1 class="text-2xl font-semibold tracking-tight">{customer.name}</h1>
		<p class="text-muted-foreground">
			{#if order.scheduledFor}
				{dayLabel(dayOf(order.scheduledFor))}, {formatTime(order.scheduledFor)}{plannedUntil(
					order.scheduledFor,
					order.scheduledUntil,
				)}
			{:else}
				{m.portal_no_time()}
			{/if}
		</p>
	</div>
	<div class="flex flex-wrap items-center gap-2">
		<EnumBadge display={orderStatusDisplay} value={order.status} />
		<EnumBadge display={orderPriorityDisplay} value={order.priority} />
		<TypeLabel type={order.type} />
	</div>
</div>

<!-- A scheduled job: on the way first (the customer reads it), or started at once; one on the way is
	started. -->
{#if actions.depart}
	<form
		{...setOut.enhance(async ({ submit }) => {
			if (await submitted(submit)) toast.success(m.portal_on_my_way_sent());
		})}
	>
		<input {...setOut.fields.id.as("hidden", String(order.id))} />
		<SubmitButton
			size="lg"
			class="h-12 w-full text-base"
			icon={TruckIcon}
			pending={setOut.pending}
			data-set-out
		>
			{m.portal_on_my_way()}
		</SubmitButton>
		<Field.FieldError errors={setOut.fields.allIssues()} class="mt-2" />
	</form>
{/if}

<!-- Under way: completing it is at the end of a long page. -->
{#if actions.work}
	<Button href="#complete" size="lg" class="h-12 w-full text-base">
		<CircleCheckIcon data-icon="inline-start" />
		{m.portal_to_complete()}
	</Button>
{/if}

{#if actions.start}
	<form
		{...startWork.enhance(async ({ submit }) => {
			if (await submitted(submit)) toast.success(m.portal_job_started());
		})}
	>
		<input {...startWork.fields.id.as("hidden", String(order.id))} />
		<SubmitButton
			size="lg"
			variant={actions.depart ? "outline" : "default"}
			class="h-12 w-full text-base"
			icon={PlayIcon}
			pending={startWork.pending}
		>
			{m.portal_start_job()}
		</SubmitButton>
		<Field.FieldError errors={startWork.fields.allIssues()} class="mt-2" />
	</form>
{/if}

<Card.Root>
	<Card.Header>
		<Card.Title>{m.portal_job()}</Card.Title>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		<p class="whitespace-pre-line">{order.description}</p>
		{#if order.units.length}
			<WorkUnits
				units={order.units}
				href={(unit) => resolve("/(field)/my/equipment/[serial]", { serial: unit.serialNumber })}
			/>
		{:else}
			<dl class="grid grid-cols-2 gap-4">
				<DetailItem label={m.portal_equipment()} value={m.portal_new_installation()} />
			</dl>
		{/if}
	</Card.Content>
</Card.Root>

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
	{@const directions = directionsTo(site)}
	<SiteCard {site} title={m.portal_site()}>
		{#snippet actions()}
			{#if directions}
				<Button
					href={directions}
					target="_blank"
					rel="noopener"
					variant="outline"
					size="lg"
					class="h-12"
				>
					<NavigationIcon data-icon="inline-start" />
					{m.portal_navigate()}
				</Button>
			{/if}
		{/snippet}
	</SiteCard>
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
		<div class="grid grid-cols-3 gap-2">
			<Button href={`tel:${contact.phone}`} variant="outline" size="lg" class="h-12">
				<PhoneIcon data-icon="inline-start" />
				{m.portal_call()}
			</Button>
			<Button
				href={`sms:${contact.phone.replace(/[^+0-9]/g, "")}`}
				variant="outline"
				size="lg"
				class="h-12"
			>
				<MessageSquareIcon data-icon="inline-start" />
				{m.orders_text_customer()}
			</Button>
			<Button href={`mailto:${contact.email}`} variant="outline" size="lg" class="h-12">
				<MailIcon data-icon="inline-start" />
				{m.portal_email()}
			</Button>
		</div>
		<p class="text-sm text-muted-foreground tabular-nums">{contact.phone}</p>
	</Card.Content>
</Card.Root>

<!-- Hours logged as one number, before time was registered per visit, stay readable. -->
<TimeCard
	{order}
	entries={data.time}
	visit={data.visit}
	canAdd={actions.time}
	size="lg"
	empty={order.laborHours ? loggedHours : undefined}
/>
{#snippet loggedHours()}
	<p class="text-lg tabular-nums">{m.common_count_hours_short({ count: order.laborHours })}</p>
{/snippet}

<ExtensionSlot
	point={orderParts}
	props={{ number: order.number, id: order.id, changed: () => partsChanged++ }}
/>

<OrderDocuments number={order.number} />
<OrderPhotosCard orderId={order.id} photos={data.photos} canAdd={actions.photo} size="lg" />

<OrderThread number={order.number} field />
<NotesCard
	owner={me.noteOwner === data.noteOwner ? me.noteOwner : null}
	number={order.number}
	orderId={order.id}
	notes={data.notes}
	canAdd={actions.note}
/>

{#if actions.work}
	<Card.Root id="complete" class="scroll-mt-[calc(var(--safe-area-top)+4.5rem)]">
		<Card.Header>
			<Card.Title>{m.portal_complete_title()}</Card.Title>
			<Card.Description>{m.portal_complete_description()}</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-6">
			{#if !data.time.length && !order.laborHours}
				<Callout tone="warning" icon={ClockIcon} title={m.portal_time_first_title()}>
					<p>{m.portal_time_first()}</p>
				</Callout>
			{/if}
			<CompleteForm
				email={customer.email}
				orderId={order.id}
				contactName={customer.contactName}
				engineerName={me.name}
				{partsChanged}
			/>
		</Card.Content>
	</Card.Root>
{:else if data.signoff}
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.portal_signed_off()}</Card.Title>
		</Card.Header>
		<Card.Content>
			<SignOff signoff={data.signoff} />
		</Card.Content>
	</Card.Root>
{/if}

<FollowUp kind="order" id={order.id} context={customer.name} />
