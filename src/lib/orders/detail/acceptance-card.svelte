<!--
	@component
	An order a customer reported in the customer portal, on its page: who reported it and when, the
	kind of fault they chose (their photos are on the page's photos card), and while it awaits
	acceptance the planner's choice: accept it (as a quote, or planned at once with an engineer, a
	day and a time) or reject it with a reason, which the customer reads. Once decided, what was
	decided, by whom.
-->
<script lang="ts">
	import CheckIcon from "@lucide/svelte/icons/check";
	import InboxIcon from "@lucide/svelte/icons/inbox";
	import XIcon from "@lucide/svelte/icons/x";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";
	import { formatDate, formatDateTime, label } from "#lib/i18n/index.ts";
	import { isAwaitingAcceptance, type OrderStatus, type ReportFault } from "#lib/models.ts";

	import {
		acceptReportedOrder,
		getAcceptanceOptions,
		rejectReportedOrder,
	} from "./acceptance.remote.ts";
	import TriageCard from "./triage-card.svelte";

	let {
		order,
		request,
	}: {
		order: { id: number; number: string; status: OrderStatus; createdAt: Temporal.Instant };
		request: {
			reporterName: string;
			decidedAt: Temporal.Instant | null;
			decidedBy: string | null;
			rejectionReason: string | null;
			fault: ReportFault | null;
		};
	} = $props();

	const awaiting = $derived(isAwaitingAcceptance(order.status));
	let accepting = $state(false);
	let rejecting = $state(false);

	// Whom it can be planned for when it's accepted.
	const options = $derived(awaiting ? await getAcceptanceOptions() : { engineers: [] });

	const accept = $derived(acceptReportedOrder.for(String(order.id)));
	const reject = $derived(rejectReportedOrder.for(String(order.id)));

	/** Fills in the acceptance dialog with the assistant's proposal, and opens it. */
	function takeOver(slot: { engineerId: number; day: string; time: string }) {
		accept.fields.engineerId.set(String(slot.engineerId));
		accept.fields.day.set(slot.day);
		accept.fields.time.set(slot.time);
		accepting = true;
	}
</script>

<Card.Root data-acceptance class={awaiting ? "border-warning/50" : undefined}>
	<Card.Header>
		<Card.Title class="flex items-center gap-2">
			<InboxIcon class="size-4" />
			{awaiting ? m.orders_acceptance_awaiting() : m.orders_acceptance_reported()}
		</Card.Title>
		<Card.Description>
			{m.orders_acceptance_reported_by({
				name: request.reporterName,
				date: formatDateTime(order.createdAt),
			})}
		</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if request.fault}
			<p class="text-sm" data-report-fault={request.fault}>
				<span class="text-muted-foreground">{m.orders_acceptance_fault()}:</span>
				{label("reportFault", request.fault)}
			</p>
		{/if}
		{#if awaiting}
			<TriageCard number={order.number} onapply={takeOver} />
			<div class="flex flex-wrap gap-2">
				<Button onclick={() => (accepting = true)}>
					<CheckIcon data-icon="inline-start" />
					{m.orders_accept()}
				</Button>
				<Button variant="outline" onclick={() => (rejecting = true)}>
					<XIcon data-icon="inline-start" />
					{m.orders_reject()}
				</Button>
			</div>
		{:else if request.rejectionReason !== null}
			<div>
				<p class="text-sm" data-decision="rejected">
					{m.orders_acceptance_rejected({
						name: request.decidedBy ?? "—",
						date: request.decidedAt ? formatDate(request.decidedAt) : "—",
					})}
				</p>
				<p class="mt-1 text-sm whitespace-pre-line text-muted-foreground">
					{request.rejectionReason}
				</p>
			</div>
		{:else if request.decidedAt}
			<p class="text-sm" data-decision="accepted">
				{m.orders_acceptance_accepted({
					name: request.decidedBy ?? "—",
					date: formatDate(request.decidedAt),
				})}
			</p>
		{/if}
	</Card.Content>
</Card.Root>

{#if awaiting}
	<FormDialog
		form={accept}
		title={m.orders_accept_title({ number: order.number })}
		description={m.orders_accept_description()}
		submitLabel={m.orders_accept()}
		submitIcon={CheckIcon}
		hidden={{ id: String(order.id) }}
		done={m.orders_accepted({ number: order.number })}
		bind:open={accepting}
	>
		<div class="flex flex-col gap-4">
			<SelectField
				field={accept.fields.engineerId}
				label={m.orders_accept_engineer()}
				placeholder={m.orders_accept_no_engineer()}
				options={options.engineers.map((each) => ({
					value: String(each.id),
					label: each.name,
				}))}
			/>
			<div class="grid gap-4 sm:grid-cols-2">
				<TextField field={accept.fields.day} label={m.orders_accept_day()} type="date" />
				<TextField field={accept.fields.time} label={m.orders_accept_time()} type="time" />
			</div>
			<AvailabilityWarning
				engineerId={accept.fields.engineerId.value()}
				day={accept.fields.day.value()}
			/>
		</div>
	</FormDialog>

	<FormDialog
		form={reject}
		title={m.orders_reject_title({ number: order.number })}
		description={m.orders_reject_description()}
		submitLabel={m.orders_reject()}
		submitIcon={XIcon}
		destructive
		hidden={{ id: String(order.id) }}
		done={m.orders_rejected({ number: order.number })}
		bind:open={rejecting}
	>
		<TextField field={reject.fields.reason} label={m.orders_reject_reason()} multiline />
	</FormDialog>
{/if}
