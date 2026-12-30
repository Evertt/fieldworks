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

	import ErrorBoundary from "#lib/errors/error-boundary.svelte";
	import { formatDate, formatDateTime, formatMinutes, label } from "#lib/i18n/index.ts";
	import { isAwaitingAcceptance, type OrderStatus } from "#lib/models.ts";

	import type { getOrder } from "../order.remote.ts";
	import OrderLink from "../ui/order-link.svelte";
	import OrderPhotos from "../ui/order-photos.svelte";
	import type { ProposedVisit } from "./acceptance-actions.svelte";
	import AssistantThinking from "./assistant-thinking.svelte";
	import TriageCard from "./triage-card.svelte";

	let {
		order,
		request,
		onaccept,
	}: {
		order: { id: number; number: string; status: OrderStatus; createdAt: Temporal.Instant };
		request: NonNullable<Awaited<ReturnType<typeof getOrder>>["request"]>;
		/** Takes the assistant's proposal over in the acceptance dialog (`propose()`). */
		onaccept: (visit: ProposedVisit) => void;
	} = $props();

	const evidence = $derived(request.followUp);
	const awaiting = $derived(isAwaitingAcceptance(order.status));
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
		{#if evidence}
			<div class="flex flex-col gap-2 text-sm wrap-anywhere" data-follow-up-evidence>
				<p class="font-medium">
					{#if evidence.source}{m.orders_follow_source()}
						<OrderLink number={evidence.source.number} />{/if}
					{#if evidence.unit}{(evidence.source ? " · " : "") + evidence.unit.serial}{/if}
				</p>
				{#if evidence.finding}
					<p class="whitespace-pre-line">
						{[evidence.finding.text, evidence.finding.remark].filter(Boolean).join(" — ")}
					</p>
				{/if}
				{#if evidence.estimatedMinutes}
					<p>{m.orders_follow_duration()} · {formatMinutes(evidence.estimatedMinutes)}</p>
				{/if}
				{#if evidence.parts.length}
					<p>
						{m.orders_follow_parts()} · {evidence.parts
							.map((part) => [part.name, part.sku].join(" · "))
							.join(", ")}
					</p>
				{/if}
				{#if evidence.photoIds.length}
					<OrderPhotos photos={evidence.photoIds.map((id) => ({ id, deletable: false }))} />
				{/if}
			</div>
		{/if}
		{#if request.fault}
			<p class="text-sm" data-report-fault={request.fault}>
				<span class="text-muted-foreground">{m.orders_acceptance_fault()}:</span>
				{label("reportFault", request.fault)}
			</p>
		{/if}
		{#if awaiting}
			<ErrorBoundary name="triage">
				<TriageCard number={order.number} onapply={onaccept} />
				{#snippet pending()}
					<AssistantThinking title={m.orders_triage_title()} />
				{/snippet}
			</ErrorBoundary>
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
