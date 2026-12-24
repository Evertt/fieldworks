<!--
	@component
	An order a customer reported in the customer portal, on its page: who reported it and when, the
	kind of fault they chose (their photos are on the page's photos card), and while it awaits
	acceptance the assistant's proposal, which `onaccept` takes over in the acceptance dialog (the
	choice itself is `<AcceptanceActions>`, at the top of the page). Once decided, what was decided,
	by whom.
-->
<script lang="ts">
	import InboxIcon from "@lucide/svelte/icons/inbox";

	import { formatDate, formatDateTime, label } from "#lib/i18n/index.ts";
	import { isAwaitingAcceptance, type OrderStatus, type ReportFault } from "#lib/models.ts";

	import { acceptReportedOrder } from "./acceptance.remote.ts";
	import TriageCard from "./triage-card.svelte";

	let {
		order,
		request,
		onaccept,
	}: {
		order: { id: number; number: string; status: OrderStatus; createdAt: Temporal.Instant };
		request: {
			reporterName: string;
			decidedAt: Temporal.Instant | null;
			decidedBy: string | null;
			rejectionReason: string | null;
			fault: ReportFault | null;
		};
		/** Opens the acceptance dialog, filled in with the proposal. */
		onaccept: () => void;
	} = $props();

	const awaiting = $derived(isAwaitingAcceptance(order.status));
	const accept = $derived(acceptReportedOrder.for(String(order.id)));

	/** Fills in the acceptance dialog with the assistant's proposal, and opens it. */
	function takeOver(slot: { engineerId: number; day: string; time: string }) {
		accept.fields.engineerId.set(String(slot.engineerId));
		accept.fields.day.set(slot.day);
		accept.fields.time.set(slot.time);
		onaccept();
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
