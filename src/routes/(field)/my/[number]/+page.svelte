<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import HistoryIcon from "@lucide/svelte/icons/history";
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
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import { SiteCard } from "#lib/customers/components.ts";
	import { dayOf } from "#lib/dates.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatDate, formatHours, formatTime } from "#lib/i18n/index.ts";
	import { isDoneOrder } from "#lib/models.ts";
	import {
		OrderDocuments,
		JobDetails,
		OrderPhotosCard,
		OrderThread,
		SignOff,
		TimeCard,
		WorkOrderLink,
	} from "#lib/orders/components.ts";
	import { fieldActions, jobSpan, plannedUntil, workerSpan } from "#lib/orders/index.ts";
	import { order as orderParts } from "#lib/portal/extensions.ts";

	import ContactButtons from "../../../contact-buttons.svelte";
	import JobCard from "../../../job-card.svelte";
	import PhoneHeading from "../../../phone-heading.svelte";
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
	/** Their days of a job of several, if they aren't on it all the time. */
	const myDays = $derived(
		data.workerDays && order.scheduledFor
			? workerSpan(jobSpan(order.scheduledFor, order.scheduledUntil), data.workerDays)
			: undefined,
	);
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
		() => {
			if (!revoked) void getMyOrder(params.number).refresh();
		},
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

<PhoneHeading
	back={{ href: resolve("/(field)/my"), label: m.portal_title() }}
	above={order.number}
	title={customer.name}
	{order}
>
	<p class="text-muted-foreground">
		{#if order.scheduledFor}
			{dayLabel(dayOf(order.scheduledFor))}, {formatTime(order.scheduledFor)}{plannedUntil(
				order.scheduledFor,
				order.scheduledUntil,
			)}{#if myDays}
				<span class="block font-medium text-foreground" data-my-days>
					{m.portal_my_days({ days: formatDate.range(myDays.from, myDays.until) })}
				</span>
			{/if}
		{:else}
			{m.portal_no_time()}
		{/if}
	</p>
</PhoneHeading>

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

<JobCard
	{order}
	href={(unit) => resolve("/(field)/my/equipment/[serial]", { serial: unit.serialNumber })}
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
		<ContactButtons phone={contact.phone} email={contact.email} text />
		<p class="text-sm text-muted-foreground tabular-nums">{contact.phone}</p>
		<Button
			href={resolve("/(field)/my/[number]/earlier", { number: order.number })}
			variant="outline"
			size="lg"
			class="h-12"
		>
			<HistoryIcon data-icon="inline-start" />
			{m.portal_earlier()}
		</Button>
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
	<p class="text-lg tabular-nums">{formatHours(order.laborHours)}</p>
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
			<!-- Another order, or another customer by now: what was signed and who it goes to were not for them. -->
			{#key `${order.id}/${order.customerId}`}
				<CompleteForm
					customerId={order.customerId}
					email={customer.email}
					orderId={order.id}
					contactName={customer.contactName}
					engineerName={me.name}
					{partsChanged}
				/>
			{/key}
		</Card.Content>
	</Card.Root>
{:else if data.signoff ?? data.unsigned}
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.portal_signed_off()}</Card.Title>
		</Card.Header>
		<Card.Content>
			<SignOff signoff={(data.signoff ?? data.unsigned)!} />
		</Card.Content>
	</Card.Root>
{/if}
{#if isDoneOrder(order.status)}
	<WorkOrderLink orderId={order.id} size="lg" />
{/if}

<FollowUp kind="order" id={order.id} context={customer.name} />
