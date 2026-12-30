<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import ClockIcon from "@lucide/svelte/icons/clock";

	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import { onAnyChange } from "#lib/components/activity/change-feed.svelte.ts";
	import Callout from "#lib/components/callout.svelte";
	import { currentDay, dayOf } from "#lib/dates.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatDate, formatMinutes, formatNumber, formatTime } from "#lib/i18n/index.ts";
	import { isDoneOrder } from "#lib/models.ts";
	import {
		OrderBadges,
		OrderDocuments,
		OrderPhotosCard,
		OrderThread,
		SignOff,
		TimeCard,
		WorkOrderLink,
		WorkPerformed,
	} from "#lib/orders/components.ts";
	import {
		fieldActions,
		jobSpan,
		photoFacts,
		plannedUntil,
		timeLines,
		timeTotals,
		workerSpan,
	} from "#lib/orders/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";
	import { type FollowUpDraft, order as orderParts } from "#lib/shells/engineer/extensions.ts";
	import { providePhotoFocus } from "#lib/shells/engineer/photo-focus.ts";
	import VisitEdit from "#lib/shells/engineer/visit-edit.svelte";
	import { provideVisitEdits } from "#lib/shells/engineer/visit-edits.svelte.ts";
	import { provideVisitProgress } from "#lib/shells/engineer/visit-progress.svelte.ts";
	import PhoneRows from "#lib/shells/phone-rows.svelte";

	import { goBackTo } from "../../../../../mobile/go-back.ts";
	import { getMyOrder } from "../engineer.remote.ts";
	import FollowUp from "../follow-up.svelte";
	import { estimateJourney, getMyJourney } from "../journey.remote.ts";
	import { getTravel } from "../travel-assistance.svelte.ts";
	import { dayLabel } from "../work.ts";
	import type { PageProps } from "./$types";
	import CompleteForm from "./complete-form.svelte";
	import { followOrder } from "./follow-order.ts";
	import NotesCard from "./notes-card.svelte";
	import TimeReview from "./time-review.svelte";
	import { visitNavigation } from "./visit/navigation.ts";
	import VisitOverview from "./visit/overview.svelte";
	import VisitProgress from "./visit/progress.svelte";
	import VisitSection from "./visit/section.svelte";
	import { watchSignedVisit } from "./visit/signed-facts.ts";
	import WorkEditor from "./work-editor.svelte";

	let { params }: PageProps = $props();
	const travel = getTravel();

	// Set up the modules' form registry before the page's first await.
	let partsChanged = $state(0);
	let timeCard = $state.raw<ReturnType<typeof TimeCard>>();
	let followUpOpen = $state(false);
	let followUpDraft = $state.raw<FollowUpDraft>();
	function openFollowUp(draft?: FollowUpDraft) {
		followUpDraft = draft;
		followUpOpen = true;
	}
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
	const affected = $derived(
		followUpDraft?.unitId
			? order.units.find((unit) => unit.id === followUpDraft?.unitId)
			: order.units.length === 1
				? order.units[0]
				: undefined,
	);
	const { customer } = $derived(data.order);
	const arrival = $derived(me.noteOwner === data.noteOwner ? data.arrival : null);
	/** Their days of a job of several, if they aren't on it all the time. */
	const myDays = $derived(
		data.workerDays && order.scheduledFor
			? workerSpan(jobSpan(order.scheduledFor, order.scheduledUntil), data.workerDays)
			: undefined,
	);
	const actions = $derived(fieldActions(order.status));
	const snapshots = $derived(
		!!data.travelAssistance && !!me.noteOwner && me.noteOwner === data.noteOwner,
	);
	const canReport = $derived(data.workRevision !== undefined && me.noteOwner === data.noteOwner);

	const href = $derived(resolve("/(mobile)/(engineer)/my/[number]", { number: order.number }));
	const { current, partTitle, rows, partHref, completeHref } = $derived(
		visitNavigation(data, href, __MOBILE_BACKEND__ ? page.url.searchParams : null),
	);

	const photoOptions = $derived(
		data.photoPoints && me.noteOwner === data.noteOwner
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
	const reviewedPhotos = $derived(photoFacts(data.photos));

	/** Whose signatures the form is for: for another order, or another customer by now, it's a new one. */
	const signing = $derived(`${order.id}/${order.customerId}`);

	watchSignedVisit(() => data);

	// The engineer feed includes their own engineer record. The signing name can
	// change there without anything changing on the order itself.
	onAnyChange((change) => {
		if (change.type === "engineer") void getCurrentUser().refresh();
		// A colleague in dispatch can move the next stop without touching this order.
		if (
			order.status === "in_progress" &&
			change.type === "order" &&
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
	{#key [signing, me.noteOwner, data.noteOwner].join("/")}
		<TimeCard
			bind:this={timeCard}
			{estimateJourney}
			match={snapshots ? travel.match(order.id, data.visit) : undefined}
			{order}
			entries={data.time}
			visit={data.visit}
			travelDay={data.travelDay}
			loadJourney={() => getMyJourney(String(order.id))}
			owner={me.noteOwner === data.noteOwner ? me.noteOwner : null}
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
	{#key [me.noteOwner, data.noteOwner, signing].join("/")}
		<OrderPhotosCard
			bind:this={photoCard}
			orderId={order.id}
			photos={data.photos}
			internalPhotos={data.internalPhotos}
			options={photoOptions}
			units={order.units}
			canAdd={actions.photo && me.noteOwner === data.noteOwner}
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
				<WorkPerformed text={data.workPerformed} />
				{#if actions.time && timeCard}
					{const mine = $derived(
						data.time.filter((entry) => entry.changeable && entry.day.equals(currentDay())),
					)}
					{#if mine.length}
						<div class="space-y-1 text-sm tabular-nums">
							<p class="font-medium">
								{m.orders_time_title()} · {formatMinutes(timeTotals(mine).payable)}
							</p>
							{#each mine as entry (entry.id)}
								<p class="text-muted-foreground">{timeLines(entry).join(" · ")}</p>
							{/each}
						</div>
					{/if}
					{#if !data.visit.startedAt && !data.time.length && !order.laborHours}
						<Callout tone="warning" icon={ClockIcon} title={m.portal_time_first_title()}>
							<p>{m.portal_time_first()}</p>
						</Callout>
					{/if}
					{#key [signing, me.noteOwner, data.noteOwner].join("/")}
						<TimeReview
							entry={timeCard.entry}
							orderId={order.id}
							existing={!!mine.length}
							canReview={!!data.visit.timeReview && me.noteOwner === data.noteOwner}
							active={current === "complete"}
						/>
					{/key}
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
						reviewedPhotos={photoOptions ? reviewedPhotos : undefined}
						reviewedWork={data.workRevision}
						customerId={order.customerId}
						email={customer.email}
						orderId={order.id}
						contactName={customer.contactName}
						engineerName={me.name}
						{partsChanged}
						saving={!!edit?.pending() || !!edit?.beforeCompletion}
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

	<FollowUp
		bind:open={
			() => followUpOpen,
			(value) => {
				followUpOpen = value;
				if (!value) followUpDraft = undefined;
			}
		}
		customerId={order.customerId}
		siteId={affected?.site.id}
		kind={followUpDraft?.unitId || affected ? "unit" : "order"}
		id={followUpDraft?.unitId ?? affected?.id ?? order.id}
		sourceOrderId={followUpDraft?.unitId || affected ? order.id : undefined}
		pointId={followUpDraft?.pointId}
		request={followUpDraft?.request}
		description={followUpDraft?.description ?? m.orders_follow_from({ number: order.number })}
		context={[
			customer.name,
			affected?.site.name ?? (data.sites.length === 1 ? data.sites[0].name : undefined),
			affected?.serialNumber,
		]
			.filter(Boolean)
			.join(" · ")}
	/>
</VisitSection>
