<!--
	@component
	One report on the planning assistant's page, with the assistant's proposal once it's asked
	(`scanning`): its urgency, a call-now flag, the engineer and slot, and the reason. A checkbox ticks
	it for the batch; it's ticked by itself when the proposal comes with a slot (`onproposal`).
-->
<script lang="ts">
	import Building2Icon from "@lucide/svelte/icons/building-2";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import PhoneIcon from "@lucide/svelte/icons/phone";
	import UserIcon from "@lucide/svelte/icons/user";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { formatDateTime, formatLongDay } from "#lib/i18n/index.ts";

	import { getTriage } from "../detail/triage.remote.ts";
	import { orderPriorityDisplay } from "../display.ts";
	import OrderLink from "../ui/order-link.svelte";

	let {
		report,
		selected = $bindable(false),
		plannedTime,
		onproposal,
	}: {
		report: {
			number: string;
			description: string;
			customer: string;
			reporterName: string | null;
			createdAt: Temporal.Instant;
			units: string[];
		};
		selected?: boolean;
		/** The time it's planned at in the batch, when another proposal took its own. */
		plannedTime?: string;
		onproposal: (slot: { engineerId: number; day: string; time: string } | null) => void;
	} = $props();

	const triage = $derived(await getTriage(report.number));

	// Hands the slot to the page once the proposal is in, and ticks the report when it has one.
	let told = false;
	$effect(() => {
		if (told) return;
		told = true;
		const slot = triage.slot;
		onproposal(slot && { engineerId: slot.engineerId, day: slot.day, time: slot.time });
		if (slot) selected = true;
	});
</script>

<li
	class={[
		"flex items-start gap-4 p-5 transition-colors",
		selected && "bg-primary/5",
		triage.callNow && "border-l-2 border-l-destructive",
	]}
	data-proposal={report.number}
>
	<input
		type="checkbox"
		class="mt-1 size-4 shrink-0 accent-primary"
		bind:checked={selected}
		disabled={!triage.slot}
		aria-label={m.orders_assistant_select({ number: report.number })}
	/>
	<div class="flex min-w-0 flex-1 flex-col gap-2">
		<div class="flex flex-wrap items-center gap-2">
			<OrderLink number={report.number} />
			<EnumBadge display={orderPriorityDisplay} value={triage.priority} />
			{#if triage.callNow}
				<span class="inline-flex items-center gap-1 text-xs font-semibold text-destructive">
					<PhoneIcon class="size-3.5" aria-hidden="true" />
					{m.orders_triage_call_now()}
				</span>
			{/if}
		</div>
		<p class="text-sm font-medium">{report.description}</p>
		<div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
			<span class="inline-flex items-center gap-1">
				<Building2Icon class="size-3" aria-hidden="true" />{report.customer}
				{#if report.units.length}· {report.units.join(", ")}{/if}
			</span>
			{#if report.reporterName}
				<span class="inline-flex items-center gap-1">
					<UserIcon class="size-3" aria-hidden="true" />{report.reporterName}
				</span>
			{/if}
			<span class="inline-flex items-center gap-1">
				<ClockIcon class="size-3" aria-hidden="true" />{formatDateTime(report.createdAt)}
			</span>
		</div>
		<div class="rounded-md border border-primary/20 bg-primary/5 p-3 text-sm">
			{#if triage.slot}
				<p>
					<span class="font-medium">{triage.slot.engineerName}</span>,
					{formatLongDay(Temporal.PlainDate.from(triage.slot.day))}
					{m.orders_triage_at({ time: plannedTime ?? triage.slot.time })}
					<span class="text-muted-foreground">
						· {m.orders_assistant_respond_before({ time: formatDateTime(triage.respondBefore) })}
					</span>
				</p>
			{/if}
			{#if triage.reason}
				<p class="mt-1 text-muted-foreground">{triage.reason}</p>
			{:else if triage.keyword}
				<p class="mt-1 text-muted-foreground">
					{m.orders_triage_keyword({ word: triage.keyword })}
				</p>
			{/if}
		</div>
	</div>
</li>
