<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import ClockIcon from "@lucide/svelte/icons/clock";

	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import { onAnyChange } from "#lib/components/activity/change-feed.svelte.ts";
	import Callout from "#lib/components/callout.svelte";
	import { dayOf } from "#lib/dates.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatDate, formatNumber, formatTime } from "#lib/i18n/index.ts";
	import { isDoneOrder } from "#lib/models.ts";
	import {
		OrderBadges,
		OrderDocuments,
		OrderPhotosCard,
		OrderThread,
		SignOff,
		TimeCard,
		WorkOrderLink,
	} from "#lib/orders/components.ts";
	import { fieldActions, jobSpan, plannedUntil, workerSpan } from "#lib/orders/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";
	import { order as orderParts } from "#lib/shells/engineer/extensions.ts";
	import VisitEdit from "#lib/shells/engineer/visit-edit.svelte";
	import { provideVisitEdits } from "#lib/shells/engineer/visit-edits.svelte.ts";
	import { provideVisitProgress } from "#lib/shells/engineer/visit-progress.svelte.ts";
	import PhoneRows from "#lib/shells/phone-rows.svelte";

	import { goBackTo } from "../../../../../mobile/go-back.ts";
	import { getMyOrder } from "../engineer.remote.ts";
	import FollowUp from "../follow-up.svelte";
	import { dayLabel } from "../work.ts";
	import type { PageProps } from "./$types";
	import CompleteForm from "./complete-form.svelte";
	import { followOrder } from "./follow-order.ts";
	import NotesCard from "./notes-card.svelte";
	import { visitNavigation } from "./visit/navigation.ts";
	import VisitOverview from "./visit/overview.svelte";
	import VisitProgress from "./visit/progress.svelte";
	import VisitSection from "./visit/section.svelte";
	import { watchSignedVisit } from "./visit/signed-facts.ts";

	let { params }: PageProps = $props();

	// Set up the modules' form registry before the page's first await.
	let partsChanged = $state(0);
	let completion = $state.raw<ReturnType<typeof CompleteForm>>();
	const firstEdit = provideVisitEdits(
		() => partsChanged++,
		(reason) => completion?.invalidate(reason),
	);
	const edit = $derived(firstEdit());
	const progress = provideVisitProgress();
	const hasOutstanding = $derived(progress.outstanding.length > 0);
	const remaining = $derived(
		m.portal_checks_remaining({ count: formatNumber(progress.outstanding.length) }),
	);

	const [data, me] = $derived(await Promise.all([getMyOrder(params.number), getCurrentUser()]));
	const order = $derived(data.order);
	const { customer } = $derived(data.order);
	/** Their days of a job of several, if they aren't on it all the time. */
	const myDays = $derived(
		data.workerDays && order.scheduledFor
			? workerSpan(jobSpan(order.scheduledFor, order.scheduledUntil), data.workerDays)
			: undefined,
	);
	const actions = $derived(fieldActions(order.status));

	const href = $derived(resolve("/(mobile)/(engineer)/my/[number]", { number: order.number }));
	const { current, partTitle, rows, partHref, completeHref } = $derived(
		visitNavigation(data, href, __MOBILE_BACKEND__ ? page.url.searchParams : null),
	);

	/** Whose signatures the form is for: for another order, or another customer by now, it's a new one. */
	const signing = $derived(`${order.id}/${order.customerId}`);

	watchSignedVisit(() => data);

	// The engineer feed includes their own engineer record. The signing name can
	// change there without anything changing on the order itself. After a reconnection (`null`) it
	// may have.
	onAnyChange((change) => {
		if (!change || change.type === "engineer") void getCurrentUser().refresh();
	});

	// Live: the office rescheduling or changing the order, its customer, or its units and sites as the
	// work record found them, shows without a reload (a unit added to the order is an order change).
	followOrder(
		() => order,
		() => void getMyOrder(params.number).refresh(),
		() => [
			`customer/${order.customerId}`,
			...order.units.map((unit) => `equipment/${unit.id}`),
			...data.sites.map((site) => `site/${site.id}`),
		],
	);
</script>

<svelte:head>
	<title>{m.portal_order_page_title({ number: order.number })}</title>
</svelte:head>

<AppBar
	back={partTitle
		? { href, label: order.number }
		: { href: resolve("/(mobile)/(engineer)/my"), label: m.portal_title() }}
	subtitle={partTitle ? customer.name : order.number}
	title={partTitle ?? customer.name}
/>
{#if !partTitle}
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
	<OrderBadges {order} />
{/if}

<VisitSection {current} view="overview">
	<VisitOverview {data} {actions} {completeHref} />
	{#if __MOBILE_BACKEND__}
		<PhoneRows label={m.portal_job()} {rows} />
	{/if}
</VisitSection>

<VisitSection {current} view="time">
	<TimeCard {order} entries={data.time} visit={data.visit} canAdd={actions.time} size="lg" />
</VisitSection>

<!-- (The app's row to it shows once a module has something here: `native.css`.) -->
<VisitSection {current} view="work">
	<ExtensionSlot
		point={orderParts}
		onfailure={progress.failed}
		props={{ number: order.number, id: order.id, changed: () => partsChanged++ }}
	/>
</VisitSection>

<VisitSection {current} view="overview">
	<OrderDocuments number={order.number} />
</VisitSection>

<VisitSection {current} view="photos">
	<OrderPhotosCard orderId={order.id} photos={data.photos} canAdd={actions.photo} size="lg" visit />
</VisitSection>
<VisitSection {current} view="chat">
	<OrderThread number={order.number} field />
</VisitSection>
<VisitSection {current} view="notes">
	<NotesCard
		owner={me.noteOwner === data.noteOwner ? me.noteOwner : null}
		number={order.number}
		orderId={order.id}
		notes={data.notes}
		canAdd={actions.note}
	/>
</VisitSection>

<VisitSection {current} view="complete" alsoOnOverview={!actions.work}>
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
				{#if hasOutstanding}
					<details
						open={progress.outstanding.some((item) => item.state === "failed" || item.warning)}
						data-outstanding
					>
						<summary class="cursor-pointer py-3 font-medium text-primary">{remaining}</summary>
						<VisitProgress {progress} href={__MOBILE_BACKEND__ ? partHref("work") : undefined} />
					</details>
				{/if}
				{#if edit}
					<VisitEdit {edit} href={__MOBILE_BACKEND__ ? partHref(edit.part ?? "work") : undefined} />
				{/if}
				{#key signing}
					<CompleteForm
						bind:this={completion}
						customerId={order.customerId}
						email={customer.email}
						orderId={order.id}
						contactName={customer.contactName}
						engineerName={me.name}
						{partsChanged}
						saving={!!edit?.pending()}
						ondone={__MOBILE_BACKEND__ ? () => goBackTo(href) : undefined}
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
</VisitSection>
<VisitSection {current} view="overview">
	{#if isDoneOrder(order.status)}
		<WorkOrderLink orderId={order.id} size="lg" />
	{/if}

	<FollowUp kind="order" id={order.id} context={customer.name} />
</VisitSection>
