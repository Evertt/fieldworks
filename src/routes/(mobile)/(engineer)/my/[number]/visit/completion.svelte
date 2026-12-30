<!--
	@component
	The end of a visit: what was done and how long it took, what is still to do, and the signatures.
	Once the job is completed, who signed.
-->
<script lang="ts">
	import ClockIcon from "@lucide/svelte/icons/clock";
	import type { ComponentProps } from "svelte";

	import Callout from "#lib/components/callout.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { formatMinutes, formatNumber } from "#lib/i18n/index.ts";
	import { SignOff, WorkPerformed } from "#lib/orders/components.ts";
	import {
		type fieldActions,
		photoFacts,
		type TimeEntryDraft,
		timeLines,
		timeTotals,
	} from "#lib/orders/index.ts";
	import VisitEdit from "#lib/shells/engineer/visit-edit.svelte";

	import type { getMyOrder } from "../../engineer.remote.ts";
	import CompleteForm from "../complete-form.svelte";
	import TimeReview from "../time-review.svelte";
	import VisitProgress from "./progress.svelte";

	let {
		data,
		actions,
		owner,
		engineerName,
		signing,
		identity,
		timeEntry,
		active,
		progress,
		edit,
		partsChanged,
		partHref,
		ondone,
	}: {
		data: Awaited<ReturnType<typeof getMyOrder>>;
		actions: ReturnType<typeof fieldActions>;
		/** Whose visit it is, or null while another account's data is still shown. */
		owner: string | null;
		engineerName: string;
		/** Whose signatures the form is for: another order or customer gets a new one. */
		signing: string;
		/** `signing`, and the account. */
		identity: string;
		timeEntry?: TimeEntryDraft;
		/** Whether the app shows this part, which proposes the time worked. */
		active: boolean;
		progress: ComponentProps<typeof VisitProgress>["progress"];
		edit?: ComponentProps<typeof VisitEdit>["edit"];
		partsChanged: number;
		/** In the app, where each part of the visit is. */
		partHref?: (part: string) => string;
		ondone?: () => void;
	} = $props();

	const order = $derived(data.order);
	const customer = $derived(order.customer);
	const hasOutstanding = $derived(progress.outstanding.length > 0);
	const remaining = $derived(
		m.portal_checks_remaining({ count: formatNumber(progress.outstanding.length) }),
	);

	let form = $state.raw<ReturnType<typeof CompleteForm>>();
	/** Clears the signatures once what they were for has changed. */
	export function invalidate(reason: string) {
		form?.invalidate(reason);
	}
</script>

{#if actions.work}
	<Card.Root id="complete" class="scroll-mt-[calc(var(--safe-area-top)+4.5rem)]">
		<Card.Header>
			<Card.Title>{m.portal_complete_title()}</Card.Title>
			<Card.Description>{m.portal_complete_description()}</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-6">
			<WorkPerformed text={data.workPerformed} />
			{#if actions.time && timeEntry}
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
				{#key identity}
					<TimeReview
						entry={timeEntry}
						orderId={order.id}
						existing={!!mine.length}
						canReview={!!data.visit.timeReview && !!owner}
						{active}
					/>
				{/key}
			{/if}
			{#if hasOutstanding}
				<details
					open={progress.outstanding.some((item) => item.state === "failed" || item.warning)}
					data-outstanding
				>
					<summary class="cursor-pointer py-3 font-medium text-primary">{remaining}</summary>
					<VisitProgress {progress} href={partHref?.("work")} />
				</details>
			{/if}
			{#if edit}
				<VisitEdit {edit} href={partHref?.(edit.part ?? "work")} />
			{/if}
			{#key signing}
				<CompleteForm
					bind:this={form}
					reviewedPhotos={owner && data.photoPoints ? photoFacts(data.photos) : undefined}
					reviewedWork={data.workRevision}
					customerId={order.customerId}
					email={customer.email}
					orderId={order.id}
					contactName={customer.contactName}
					{engineerName}
					{partsChanged}
					saving={!!edit?.pending() || !!edit?.beforeCompletion}
					{ondone}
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
