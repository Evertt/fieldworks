<!--
	@component
	The dispatch assistant's proposal for a report awaiting acceptance, inside its acceptance card:
	the urgency and by when to respond, why (the model's reason, or the keyword the rules went by), a
	call-now warning, repeat reports on the same unit, the engineer and slot fixed code found, and
	the engineer's briefing and parts. "Take over proposal" fills in the acceptance dialog with the
	slot (`onapply`); the planner still decides there. Load it in an `ErrorBoundary` with a `pending`
	snippet: the model takes a few seconds, and the page shouldn't wait for it.
-->
<script lang="ts">
	import PhoneIcon from "@lucide/svelte/icons/phone";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";
	import WandIcon from "@lucide/svelte/icons/wand-sparkles";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import Callout from "#lib/components/callout.svelte";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { formatDateTime, formatLongDay, formatNumber, label } from "#lib/i18n/index.ts";

	import { orderPriorityDisplay } from "../display.ts";
	import OrderLink from "../ui/order-link.svelte";
	import type { ProposedVisit } from "./acceptance-actions.svelte";
	import { getTriage } from "./triage.remote.ts";

	let {
		number,
		onapply,
	}: {
		number: string;
		onapply: (visit: ProposedVisit) => void;
	} = $props();

	const triage = $derived(await getTriage(number));
	refreshOnActivity(() => getTriage(number).refresh(), {
		types: ["order", "engineer", "workforce_absence"],
	});
</script>

<section
	class="flex flex-col gap-3 rounded-lg border border-info/30 bg-info/5 p-4"
	data-triage={triage.source}
	aria-label={m.orders_triage_title()}
>
	<header class="flex flex-wrap items-center justify-between gap-2">
		<h3 class="flex items-center gap-2 text-sm font-semibold">
			<SparklesIcon class="size-4 text-info" aria-hidden="true" />
			{m.orders_triage_title()}
		</h3>
		<span class="text-xs text-muted-foreground">
			{triage.source === "claude" ? m.orders_triage_by_claude() : m.orders_triage_by_rules()}
		</span>
	</header>

	{#if triage.callNow}
		<Callout tone="danger" icon={PhoneIcon} title={m.orders_triage_call_now()} data-call-now>
			{m.orders_triage_call_now_text()}
		</Callout>
	{/if}

	<dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
		<div>
			<dt class="text-muted-foreground">{m.orders_triage_priority()}</dt>
			<dd class="mt-1 flex flex-wrap items-center gap-2">
				<EnumBadge display={orderPriorityDisplay} value={triage.priority} />
				{#if triage.priority !== triage.reportedPriority}
					<span class="text-xs text-muted-foreground">
						{m.orders_triage_reported_as({
							priority: label("orderPriority", triage.reportedPriority),
						})}
					</span>
				{/if}
			</dd>
		</div>
		<div>
			<dt class="text-muted-foreground">{m.orders_triage_respond_before()}</dt>
			<dd class="mt-1 font-medium">{formatDateTime(triage.respondBefore)}</dd>
		</div>
		{#if triage.slot}
			<div class="sm:col-span-2">
				<dt class="text-muted-foreground">{m.orders_triage_suggested()}</dt>
				<dd class="mt-1" data-triage-slot>
					<span class="font-medium">{triage.slot.engineerName}</span>,
					{formatLongDay(Temporal.PlainDate.from(triage.slot.day))}
					{m.orders_triage_at({ time: triage.slot.time })}
					<span class="text-muted-foreground">
						{#if triage.slot.specialtyKnown}
							· {triage.slot.matchesSpecialty
								? m.orders_triage_specialty_match()
								: m.orders_triage_no_specialty()}
						{/if}
						·
						{m.orders_triage_jobs_that_day({ count: triage.slot.jobsThatDay })}
					</span>
				</dd>
			</div>
		{/if}
	</dl>

	{#if triage.reason}
		<p class="text-sm">{triage.reason}</p>
	{:else if triage.keyword}
		<p class="text-sm text-muted-foreground">
			{m.orders_triage_keyword({ word: triage.keyword })}
		</p>
	{/if}

	{#if triage.duplicates.length}
		<Callout tone="warning" title={m.orders_triage_duplicates()} data-duplicates>
			<ul class="flex flex-col gap-1">
				{#each triage.duplicates as duplicate (duplicate.number)}
					<li>
						<OrderLink number={duplicate.number} />
						<span class="text-muted-foreground">
							· {formatDateTime(duplicate.createdAt)} · {duplicate.description}
						</span>
					</li>
				{/each}
			</ul>
		</Callout>
	{/if}

	{#if triage.briefing || triage.parts.length || triage.estimatedHours}
		<div class="flex flex-col gap-1 text-sm">
			<p class="text-muted-foreground">{m.orders_triage_briefing()}</p>
			{#if triage.briefing}<p>{triage.briefing}</p>{/if}
			{#if triage.estimatedHours}
				<p>
					<span class="text-muted-foreground">{m.orders_triage_estimate()}:</span>
					{m.orders_triage_hours({ hours: formatNumber(triage.estimatedHours) })}
				</p>
			{/if}
			{#if triage.parts.length}
				<p>
					<span class="text-muted-foreground">{m.orders_triage_parts()}:</span>
					{triage.parts.join(", ")}
				</p>
			{/if}
		</div>
	{/if}

	{#if triage.slot}
		{const slot = $derived(triage.slot)}
		<div>
			<Button
				variant="secondary"
				onclick={() => onapply({ engineerId: slot.engineerId, day: slot.day, time: slot.time })}
			>
				<WandIcon data-icon="inline-start" />
				{m.orders_triage_apply()}
			</Button>
		</div>
	{/if}
</section>
