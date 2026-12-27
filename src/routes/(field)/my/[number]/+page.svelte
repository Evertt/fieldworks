<script lang="ts">
	import { beforeNavigate, goto } from "$app/navigation";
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
	import Callout from "#lib/components/callout.svelte";
	import DetailItem from "#lib/components/detail-item.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import { SiteCard } from "#lib/customers/components.ts";
	import { dayOf } from "#lib/dates.ts";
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
		VisitDocument,
		TimeCard,
		WorkOrderLink,
	} from "#lib/orders/components.ts";
	import { Corrections } from "#lib/orders/components.ts";
	import {
		fieldActions,
		jobSpan,
		plannedUntil,
		timeTotals,
		workerSpan,
	} from "#lib/orders/index.ts";
	import { order as orderParts } from "#lib/portal/extensions.ts";
	import VisitEdit from "#lib/portal/visit-edit.svelte";
	import { provideVisitEdits } from "#lib/portal/visit-edits.svelte.ts";
	import { provideVisitProgress } from "#lib/portal/visit-progress.svelte.ts";

	import { goBackTo } from "../../../../mobile/go-back.ts";
	import ContactButtons from "../../../contact-buttons.svelte";
	import FootAction from "../../../foot-action.svelte";
	import JobCard from "../../../job-card.svelte";
	import PhoneHeading from "../../../phone-heading.svelte";
	import PhoneRows from "../../../phone-rows.svelte";
	import { currentHandover } from "../../handover.svelte.ts";
	import FollowUp from "../follow-up.svelte";
	import { getMyOrder, setOut, startWork } from "../portal.remote.ts";
	import { dayLabel } from "../work.ts";
	import type { PageProps } from "./$types";
	import CompleteForm from "./complete-form.svelte";
	import { followOrder } from "./follow-order.ts";
	import NotesCard from "./notes-card.svelte";
	import VisitProgress from "./visit-progress.svelte";
	import VisitReview from "./visit-review.svelte";

	let { params }: PageProps = $props();

	// Set up the modules' form registry before the page's first await.
	let partsChanged = $state(0);
	const firstEdit = provideVisitEdits(() => partsChanged++);
	const edit = $derived(firstEdit());
	const progress = provideVisitProgress();
	// Moving among the parts keeps the same mounted forms. Leaving the job destroys
	// them, so bring the unsaved work and its Save, Review and Discard actions forward.
	beforeNavigate(({ from, to, shallow, willUnload, cancel, type }) => {
		if (!edit || shallow || from?.url.pathname === to?.url.pathname) return;
		cancel();
		if (willUnload) return;
		const showEdit = () => {
			if (__MOBILE_BACKEND__ && part !== "complete") {
				void goto(partHref("complete"), { replace: true });
			} else {
				document.querySelector("[data-visit-edit]")?.scrollIntoView({ block: "center" });
			}
		};
		if (type === "popstate") window.addEventListener("popstate", showEdit, { once: true });
		else queueMicrotask(showEdit);
	});
	const blocked = $derived(progress.outstanding.length > 0);
	const remaining = $derived(
		m.portal_checks_remaining({ count: formatNumber(progress.outstanding.length) }),
	);

	const [data, me] = $derived(await Promise.all([getMyOrder(params.number), getCurrentUser()]));
	const completionTitle = $derived(
		data.reviewedSigning ? m.portal_visit_action() : m.portal_complete_title(),
	);
	const handover = currentHandover();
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

	/*
	 * In the mobile app the order's page is short, and leads on to its time, photos and so on, each a
	 * page of its own (`?part=time`, which `src/mobile/stack.ts` counts as one). They're all of this
	 * page, so they open at once. Keep typed values, but discard signatures when leaving sign-off.
	 */
	const href = $derived(resolve("/(field)/my/[number]", { number: order.number }));
	const minutes = $derived(timeTotals(data.time).payable);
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
			value: data.photos.length ? formatNumber(data.photos.length) : undefined,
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
		part === "complete"
			? data.copy
				? m.portal_signed_off()
				: blocked
					? remaining
					: completionTitle
			: parts.find(({ id }) => id === part)?.label,
	);
	/** The classes of what's on the page itself (null) or on that of a part. On the web it's one page. */
	const on = (...where: (string | null)[]) =>
		!__MOBILE_BACKEND__ || where.includes(partTitle ? part : null) ? "contents" : "hidden";
	/** Whose signatures the form is for: for another order, or another customer by now, it's a new one. */
	const signing = $derived(`${order.id}/${order.customerId}`);

	// Interim client guard until the server can compare the approved work record. Exclude
	// private notes and messages. The modules also signal their own changes via partsChanged.
	const work = $derived(
		JSON.stringify([order, data.sites, data.time, data.photos, data.colleagues]),
	);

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
	{#if data.copy && data.copy !== "restricted"}
		<Corrections
			number={order.number}
			id={order.id}
			onhand={(proposal, code, refresh) => {
				handover.open({
					kind: "correction",
					review: { document: proposal.document, revision: proposal.revision },
					number: order.number,
					token: proposal.token,
					owner: data.noteOwner,
					operation: crypto.randomUUID(),
					contact: contact.name ?? "",
					code,
					returned: () => {
						void getMyOrder(params.number).refresh();
						refresh();
					},
				});
			}}
		/>
	{/if}
	{#if __MOBILE_BACKEND__}
		<ContactButtons phone={contact.phone} email={contact.email} text />
	{/if}

	<FootAction>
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
			<Button
				href={__MOBILE_BACKEND__ ? partHref("complete") : "#complete"}
				size="lg"
				class="h-12 w-full text-base"
			>
				<CircleCheckIcon data-icon="inline-start" />
				{edit
					? m.portal_edit_review()
					: blocked
						? remaining
						: data.reviewedSigning
							? completionTitle
							: m.portal_to_complete()}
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
	</FootAction>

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
	<TimeCard {order} entries={data.time} visit={data.visit} canAdd={actions.time} size="lg" />
</div>

<!-- (The app's row to it shows once a module has something here: `native.css`.) -->
<div class={on("work")} id="visit-work" data-part-work>
	<ExtensionSlot
		point={orderParts}
		onfailure={progress.failed}
		props={{ number: order.number, id: order.id, changed: () => partsChanged++ }}
	/>
</div>

<div class={on(null)}>
	<OrderDocuments number={order.number} />
</div>

<div class={on("photos")} data-part>
	<OrderPhotosCard orderId={order.id} photos={data.photos} canAdd={actions.photo} size="lg" visit />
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
				<Card.Title>{blocked ? remaining : completionTitle}</Card.Title>
				{#if !edit && !blocked}
					<Card.Description
						>{data.reviewedSigning
							? m.portal_visit_wait()
							: m.portal_complete_description()}</Card.Description
					>
				{/if}
			</Card.Header>
			<Card.Content class="flex flex-col gap-6">
				{#if !data.time.length && !order.laborHours}
					<Callout tone="warning" icon={ClockIcon} title={m.portal_time_first_title()}>
						<p>{m.portal_time_first()}</p>
					</Callout>
				{/if}
				{#if edit}
					<VisitEdit {edit} href={__MOBILE_BACKEND__ ? partHref(edit.part ?? "work") : undefined} />
				{:else if blocked}
					<VisitProgress {progress} href={__MOBILE_BACKEND__ ? partHref("work") : undefined} />
				{/if}
				<!-- Keep typed names through a correction. Only the same customer can reuse them. -->
				<div class={edit || blocked ? "hidden" : "contents"}>
					{#key signing}
						{#if data.reviewedSigning}
							<VisitReview
								orderId={order.id}
								customerId={order.customerId}
								owner={data.noteOwner}
								address={customer.email}
								contact={customer.contactName}
								blocked={!!edit || blocked || (!!__MOBILE_BACKEND__ && part !== "complete")}
								workHref={__MOBILE_BACKEND__ ? partHref("work") : "#visit-work"}
								ondone={() =>
									document
										.querySelector("[data-approved-visit]")
										?.scrollIntoView({ block: "start" })}
							/>
						{:else}
							<CompleteForm
								customerId={order.customerId}
								email={customer.email}
								orderId={order.id}
								contactName={customer.contactName}
								engineerName={me.name}
								{partsChanged}
								{work}
								active={!edit && !blocked && (!__MOBILE_BACKEND__ || part === "complete")}
								ondone={__MOBILE_BACKEND__ ? () => goBackTo(href) : undefined}
							/>
						{/if}
					{/key}
				</div>
			</Card.Content>
		</Card.Root>
	{:else if edit}
		<VisitEdit {edit} href={__MOBILE_BACKEND__ ? partHref(edit.part ?? "work") : undefined} />
	{:else if data.signoff ?? data.unsigned}
		<Card.Root data-approved-visit class="scroll-mt-[calc(var(--safe-area-top)+4.5rem)]">
			{#if !__MOBILE_BACKEND__ || part !== "complete" || !data.copy}
				<Card.Header>
					<Card.Title>{m.portal_signed_off()}</Card.Title>
				</Card.Header>
			{/if}
			<Card.Content>
				{#if data.copy && data.copy !== "restricted"}
					<VisitDocument document={data.copy.document} copy={data.copy} />
					{#if __MOBILE_BACKEND__ && part === "complete"}
						<div class="mt-6"><WorkOrderLink orderId={order.id} size="lg" /></div>
					{/if}
				{:else if !data.copy}
					<SignOff signoff={(data.signoff ?? data.unsigned)!} />
				{/if}
			</Card.Content>
		</Card.Root>
	{/if}
</div>
<div class={on(null)}>
	{#if isDoneOrder(order.status)}
		<WorkOrderLink orderId={order.id} size="lg" />
	{/if}

	<FollowUp kind="order" id={order.id} context={customer.name} />
</div>
