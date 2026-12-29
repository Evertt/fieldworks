<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import CameraIcon from "@lucide/svelte/icons/camera";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import HistoryIcon from "@lucide/svelte/icons/history";
	import MessageSquareIcon from "@lucide/svelte/icons/message-square";
	import PackageIcon from "@lucide/svelte/icons/package";
	import PhoneIcon from "@lucide/svelte/icons/phone";
	import PlayIcon from "@lucide/svelte/icons/play";
	import StickyNoteIcon from "@lucide/svelte/icons/sticky-note";
	import TruckIcon from "@lucide/svelte/icons/truck";
	import { toast } from "svelte-sonner";

	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import { onAnyChange } from "#lib/components/activity/change-feed.svelte.ts";
	import Callout from "#lib/components/callout.svelte";
	import DetailItem from "#lib/components/detail-item.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import { SiteCard } from "#lib/customers/components.ts";
	import { currentDay, dayOf } from "#lib/dates.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import {
		formatDate,
		formatHours,
		formatMinutes,
		formatNumber,
		formatTime,
	} from "#lib/i18n/index.ts";
	import { isDoneOrder, isOpenOrder } from "#lib/models.ts";
	import {
		OrderDocuments,
		JobDetails,
		OrderPhotosCard,
		OrderThread,
		SignOff,
		TimeCard,
		WorkOrderLink,
		WorkPerformed,
	} from "#lib/orders/components.ts";
	import {
		fieldActions,
		timeLines,
		photoFacts,
		jobSpan,
		labourBasis,
		plannedUntil,
		timeTotals,
		workerSpan,
	} from "#lib/orders/index.ts";
	import { type FollowUpDraft, order as orderParts } from "#lib/portal/extensions.ts";
	import { providePhotoFocus } from "#lib/portal/photo-focus.ts";
	import VisitEdit from "#lib/portal/visit-edit.svelte";
	import {
		provideVisitEdits,
		signedRows,
		watchSignedWork,
	} from "#lib/portal/visit-edits.svelte.ts";
	import { provideVisitProgress } from "#lib/portal/visit-progress.svelte.ts";

	import { goBackTo } from "../../../../mobile/go-back.ts";
	import ContactButtons from "../../../contact-buttons.svelte";
	import FootAction from "../../../foot-action.svelte";
	import JobCard from "../../../job-card.svelte";
	import PhoneHeading from "../../../phone-heading.svelte";
	import PhoneRows from "../../../phone-rows.svelte";
	import FollowUp from "../follow-up.svelte";
	import { estimateJourney, getMyJourney } from "../journey.remote.ts";
	import { getMyOrder, setOut, startWork } from "../portal.remote.ts";
	import { getTravel } from "../travel-assistance.svelte.ts";
	import TravelSetting from "../travel-setting.svelte";
	import { dayLabel, jobContact } from "../work.ts";
	import type { PageProps } from "./$types";
	import Arrival from "./arrival.svelte";
	import CompleteForm from "./complete-form.svelte";
	import { followOrder } from "./follow-order.ts";
	import NotesCard from "./notes-card.svelte";
	import TimeReview from "./time-review.svelte";
	import VisitProgress from "./visit-progress.svelte";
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
	const contact = $derived(arrival?.contact ?? jobContact(order));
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

	/*
	 * In the mobile app the order's page is short, and leads on to its time, photos and so on, each a
	 * page of its own (`?part=time`, which `src/mobile/stack.ts` counts as one). They're all of this
	 * page, so they open at once and keep edits when switching parts.
	 */
	const href = $derived(resolve("/(field)/my/[number]", { number: order.number }));
	const minutes = $derived(timeTotals(data.time).payable);
	const photoCount = $derived(data.photos.length + (data.internalPhotos?.length ?? 0));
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
						return serial ? resolve("/(field)/my/equipment/[serial]", { serial }) : href;
					},
				}
			: undefined,
	);
	const parts = $derived([
		{
			id: "time",
			label: m.orders_time_title(),
			icon: ClockIcon,
			value: minutes
				? formatMinutes(minutes)
				: order.laborHours
					? formatHours(order.laborHours)
					: undefined,
		},
		{ id: "work", label: m.portal_part_work(), icon: PackageIcon },
		{
			id: "photos",
			label: m.orders_photos(),
			icon: CameraIcon,
			value: photoCount ? formatNumber(photoCount) : undefined,
		},
		{ id: "chat", label: m.orders_chat_title(), icon: MessageSquareIcon },
		{
			id: "notes",
			label: m.portal_notes(),
			icon: StickyNoteIcon,
			value: data.notes.length ? formatNumber(data.notes.length) : undefined,
		},
	]);
	const partHref = (id: string) => `${href}?part=${id}`;
	const part = $derived(__MOBILE_BACKEND__ ? page.url.searchParams.get("part") : null);
	const partTitle = $derived(
		part === "complete" ? m.portal_complete_title() : parts.find(({ id }) => id === part)?.label,
	);
	/** The classes of what's on the page itself (null) or on that of a part. On the web it's one page. */
	const on = (...where: (string | null)[]) =>
		!__MOBILE_BACKEND__ || where.includes(partTitle ? part : null) ? "contents" : "hidden";
	/** Whose signatures the form is for: for another order, or another customer by now, it's a new one. */
	const signing = $derived(`${order.id}/${order.customerId}`);

	// The order and customer key the form. Scheduling, contacts and internal notes can
	// change independently of the work the two people are signing for.
	watchSignedWork(m.portal_work_changed, () => [order.description, order.customerRemarks]);
	watchSignedWork(m.portal_report_review, () => data.workPerformed);
	watchSignedWork(m.portal_equipment_changed, () => [
		signedRows(data.sites, (site) => [
			site.id,
			site.address,
			site.postalCode,
			site.city,
			site.country,
		]),
		signedRows(order.units, (unit) => [unit.id, unit.serialNumber, unit.site.id, unit.locationId]),
	]);
	const reviewedPhotos = $derived(photoFacts(data.photos));
	watchSignedWork(m.portal_photos_changed, () => reviewedPhotos);
	watchSignedWork(m.portal_time_changed, () => [
		labourBasis(order.laborHours, data.time).minutes,
		// The work order gives travel per visit, combining both legs.
		signedRows(data.time, (entry) => [
			entry.day,
			entry.engineerId,
			entry.workStart,
			entry.workEnd,
			entry.breakMinutes,
			entry.workMinutes,
			entry.extraMinutes,
			entry.extraMinutes ? entry.extraDescription : null,
			entry.extraMinutes > 0 && entry.extraUnforeseen,
			entry.correctionMinutes,
			entry.travelToMinutes + entry.travelBackMinutes,
			entry.distanceTo + entry.distanceBack,
		]),
	]);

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

<PhoneHeading
	back={partTitle
		? { href, label: order.number }
		: { href: resolve("/(field)/my"), label: m.portal_title() }}
	above={partTitle ? customer.name : order.number}
	title={partTitle ?? customer.name}
	order={partTitle ? undefined : order}
>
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
	{/if}
</PhoneHeading>

<div class={on(null)}>
	{#if __MOBILE_BACKEND__}
		<ContactButtons phone={contact.phone} email={contact.email} text />
	{/if}

	{#if snapshots && (actions.depart || actions.start || actions.work)}<TravelSetting />{/if}
	<FootAction>
		<!-- A scheduled job: on the way first (the customer reads it), or started at once; one on the way is
	started. -->
		{#if actions.depart}
			<form
				{...setOut.enhance(async ({ submit }) => {
					const finish = travel.begin(order.id, "depart", snapshots);
					const accepted = await submitted(submit);
					finish?.(accepted);
					if (accepted) toast.success(m.portal_on_my_way_sent());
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
			<Button
				href={__MOBILE_BACKEND__ ? partHref("complete") : "#complete"}
				size="lg"
				class="h-auto min-h-12 w-full text-base whitespace-normal"
			>
				<CircleCheckIcon data-icon="inline-start" />
				{m.portal_to_complete()}
			</Button>
		{/if}

		{#if actions.start}
			<form
				{...startWork.enhance(async ({ submit }) => {
					const finish = travel.begin(order.id, "start", snapshots);
					const accepted = await submitted(submit);
					finish?.(accepted);
					if (accepted) toast.success(m.portal_job_started());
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
	</FootAction>

	<JobCard
		{order}
		href={(unit) => resolve("/(field)/my/equipment/[serial]", { serial: unit.serialNumber })}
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
					href={resolve("/(field)/my/[number]/earlier", { number: order.number })}
					variant="outline"
					size="lg"
					class="h-12"
				>
					<HistoryIcon data-icon="inline-start" />
					{m.portal_earlier()}
				</Button>{/if}
		</Card.Content>
	</Card.Root>

	{#if __MOBILE_BACKEND__}
		<PhoneRows
			label={m.portal_job()}
			rows={parts.map((row) => ({ ...row, href: partHref(row.id) }))}
		/>
	{/if}
</div>

<div class={on("time")} data-part>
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
</div>

<div class={on("work")} id="visit-work" data-part-work>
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
</div>

<div class={on(null)}>
	<OrderDocuments number={order.number} />
</div>

<div class={on("photos")} data-part>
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
</div>
<div class={on("chat")} data-part>
	<OrderThread number={order.number} field />
</div>
<div class={on("notes")} data-part>
	<NotesCard
		owner={me.noteOwner === data.noteOwner ? me.noteOwner : null}
		number={order.number}
		orderId={order.id}
		notes={data.notes}
		canAdd={actions.note}
	/>
</div>

<div
	class={on("complete", ...(actions.work ? [] : [null]))}
	data-part={actions.work ? "" : undefined}
>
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
							card={timeCard}
							orderId={order.id}
							existing={!!mine.length}
							canReview={!!data.visit.timeReview && me.noteOwner === data.noteOwner}
							active={part === "complete"}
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
</div>
<div class={on(null)}>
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
</div>
