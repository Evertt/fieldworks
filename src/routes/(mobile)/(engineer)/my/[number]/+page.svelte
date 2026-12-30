<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import { onAnyChange } from "#lib/components/activity/change-feed.svelte.ts";
	import { dayOf } from "#lib/dates.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatDate, formatTime } from "#lib/i18n/index.ts";
	import { isDoneOrder } from "#lib/models.ts";
	import {
		OrderBadges,
		OrderDocuments,
		OrderPhotosCard,
		OrderThread,
		TimeCard,
		WorkOrderLink,
		WorkPerformed,
	} from "#lib/orders/components.ts";
	import { fieldActions, jobSpan, plannedUntil, workerSpan } from "#lib/orders/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";
	import { type FollowUpDraft, order as orderParts } from "#lib/shells/engineer/extensions.ts";
	import { providePhotoFocus } from "#lib/shells/engineer/photo-focus.ts";
	import { provideVisitEdits } from "#lib/shells/engineer/visit-edits.svelte.ts";
	import { provideVisitProgress } from "#lib/shells/engineer/visit-progress.svelte.ts";
	import PhoneRows from "#lib/shells/phone-rows.svelte";

	import { goBackTo } from "../../../../../mobile/go-back.ts";
	import { getMyOrder } from "../engineer.remote.ts";
	import { estimateJourney, getMyJourney } from "../journey.remote.ts";
	import { getTravel } from "../travel-assistance.svelte.ts";
	import { dayLabel } from "../work.ts";
	import type { PageProps } from "./$types";
	import { followOrder } from "./follow-order.ts";
	import NotesCard from "./notes-card.svelte";
	import VisitCompletion from "./visit/completion.svelte";
	import VisitFollowUp from "./visit/follow-up.svelte";
	import { visitNavigation } from "./visit/navigation.ts";
	import VisitOverview from "./visit/overview.svelte";
	import VisitSection from "./visit/section.svelte";
	import { watchSignedVisit } from "./visit/signed-facts.ts";
	import WorkEditor from "./work-editor.svelte";

	let { params }: PageProps = $props();
	const travel = getTravel();

	// Set up the modules' form registry before the page's first await.
	let partsChanged = $state(0);
	let timeCard = $state.raw<ReturnType<typeof TimeCard>>();
	let followUp = $state.raw<ReturnType<typeof VisitFollowUp>>();
	const openFollowUp = (draft?: FollowUpDraft) => followUp?.open(draft);
	let completion = $state.raw<ReturnType<typeof VisitCompletion>>();
	const firstEdit = provideVisitEdits(
		() => partsChanged++,
		(reason) => completion?.invalidate(reason),
	);
	const edit = $derived(firstEdit());
	const progress = provideVisitProgress();

	let photoCard = $state.raw<ReturnType<typeof OrderPhotosCard>>();
	const focus = providePhotoFocus({
		get enabled() {
			return !!photoOptions && actions.photo;
		},
		get href() {
			return __MOBILE_BACKEND__ ? partHref("photos") : "#photos";
		},
		choose: (unitId, pointId) => photoCard?.choose(unitId, pointId),
	});

	const [data, me] = $derived(await Promise.all([getMyOrder(params.number), getCurrentUser()]));
	const order = $derived(data.order);
	const { customer } = $derived(data.order);
	/** The engineer, or null while the data is another account's: it offers them nothing then. */
	const owner = $derived(me.noteOwner === data.noteOwner ? me.noteOwner : null);
	const arrival = $derived(owner ? data.arrival : null);
	/** Their days of a job of several, if they aren't on it all the time. */
	const myDays = $derived(
		data.workerDays && order.scheduledFor
			? workerSpan(jobSpan(order.scheduledFor, order.scheduledUntil), data.workerDays)
			: undefined,
	);
	const actions = $derived(fieldActions(order.status));
	const snapshots = $derived(!!data.travelAssistance && !!owner);
	const canReport = $derived(data.workRevision !== undefined && !!owner);

	const href = $derived(resolve("/(mobile)/(engineer)/my/[number]", { number: order.number }));
	const { current, partTitle, rows, partHref, completeHref } = $derived(
		visitNavigation(data, href, __MOBILE_BACKEND__ ? page.url.searchParams : null),
	);

	const photoOptions = $derived(
		data.photoPoints && owner
			? {
					orderId: order.id,
					units: order.units,
					owner: data.noteOwner,
					points: data.photoPoints,
					source: (unitId: number, pointId?: number) => {
						const serial = order.units.find((u) => u.id === unitId)?.serialNumber;
						if (pointId) return (__MOBILE_BACKEND__ ? partHref("work") : "") + `#point-${pointId}`;
						return serial
							? resolve("/(mobile)/(engineer)/my/equipment/[serial]", { serial })
							: href;
					},
				}
			: undefined,
	);

	/** Whose signatures the form is for: for another order, or another customer by now, it's a new one. */
	const signing = $derived(`${order.id}/${order.customerId}`);
	/** The same for what a form or proposal holds of an account too. */
	const identity = $derived([signing, me.noteOwner, data.noteOwner].join("/"));

	watchSignedVisit(() => data);

	// The engineer feed includes their own engineer record. The signing name can
	// change there without anything changing on the order itself. After a reconnection (`null`) it
	// may have.
	onAnyChange((change) => {
		if (!change || change.type === "engineer") void getCurrentUser().refresh();
		// A colleague in dispatch can move the next stop without touching this order. After a
		// reconnection `followOrder()` below reads it again.
		if (
			order.status === "in_progress" &&
			change?.type === "order" &&
			String(change.id) !== String(order.id)
		)
			void getMyOrder(params.number).refresh();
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
	<VisitOverview {data} {arrival} {snapshots} {actions} {completeHref} />
	{#if __MOBILE_BACKEND__}
		<PhoneRows label={m.portal_job()} {rows} />
	{/if}
</VisitSection>

<VisitSection {current} view="time">
	{#key identity}
		<TimeCard
			bind:this={timeCard}
			{estimateJourney}
			match={snapshots ? travel.match(order.id, data.visit) : undefined}
			{order}
			entries={data.time}
			visit={data.visit}
			travelDay={data.travelDay}
			loadJourney={() => getMyJourney(String(order.id))}
			{owner}
			canAdd={actions.time}
			size="lg"
		/>
	{/key}
</VisitSection>

<VisitSection {current} view="work">
	<div class="contents">
		{#if canReport}
			{#key [signing, data.noteOwner].join("/")}
				<WorkEditor
					editable={actions.work}
					{order}
					owner={data.noteOwner}
					text={data.workPerformed}
					revision={data.workRevision}
					assistance={data.reportTools}
					onfollowup={openFollowUp}
				/>
			{/key}
		{/if}
	</div>
	<div class="contents">
		{#if (!actions.work || !canReport) && data.workPerformed}
			<Card.Root><Card.Content><WorkPerformed text={data.workPerformed} /></Card.Content></Card.Root
			>
		{/if}
	</div>
	<ExtensionSlot
		point={orderParts}
		onfailure={progress.failed}
		props={{
			number: order.number,
			id: order.id,
			changed: () => partsChanged++,
			onfollowup: openFollowUp,
		}}
	/>
</VisitSection>

<VisitSection {current} view="overview">
	<OrderDocuments number={order.number} />
</VisitSection>

<VisitSection {current} view="photos">
	{#key identity}
		<OrderPhotosCard
			bind:this={photoCard}
			orderId={order.id}
			photos={data.photos}
			internalPhotos={data.internalPhotos}
			options={photoOptions}
			units={order.units}
			canAdd={actions.photo && !!owner}
			size="lg"
			visit
		/>
	{/key}
</VisitSection>
<VisitSection {current} view="chat">
	<OrderThread number={order.number} field />
</VisitSection>
<VisitSection {current} view="notes">
	<NotesCard
		{owner}
		number={order.number}
		orderId={order.id}
		notes={data.notes}
		canAdd={actions.note}
	/>
</VisitSection>

<VisitSection {current} view="complete" alsoOnOverview={!actions.work}>
	<VisitCompletion
		bind:this={completion}
		{data}
		{actions}
		{owner}
		engineerName={me.name}
		{signing}
		{identity}
		timeEntry={timeCard?.entry}
		active={current === "complete"}
		{progress}
		{edit}
		{partsChanged}
		partHref={__MOBILE_BACKEND__ ? partHref : undefined}
		ondone={__MOBILE_BACKEND__ ? () => goBackTo(href) : undefined}
	/>
</VisitSection>
<VisitSection {current} view="overview">
	{#if isDoneOrder(order.status)}
		<WorkOrderLink orderId={order.id} size="lg" />
	{/if}

	<VisitFollowUp bind:this={followUp} {data} />
</VisitSection>
