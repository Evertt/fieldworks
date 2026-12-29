<!--
	@component
	The planning assistant (`/assistant`): the reports awaiting acceptance; "Scan with AI" asks the
	assistant for a proposal on each (they come in one by one), ticks those with a slot, and
	"Approve and plan" accepts the ticked ones on their proposed engineer and slot in one go. The
	assistant proposes; the planner decides, here or on each report's own page.
-->
<script lang="ts">
	import CheckCheckIcon from "@lucide/svelte/icons/check-check";
	import ClipboardCheckIcon from "@lucide/svelte/icons/clipboard-check";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import InboxIcon from "@lucide/svelte/icons/inbox";
	import ListChecksIcon from "@lucide/svelte/icons/list-checks";
	import ScanSearchIcon from "@lucide/svelte/icons/scan-search";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";
	import TargetIcon from "@lucide/svelte/icons/target";
	import { toast } from "svelte-sonner";

	import { ran } from "#lib/components/form/submitted.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { JOB_HOURS } from "../appointment.ts";
	import { approveProposals, getAssistantQueue, getRecentWorkOrders } from "./assistant.remote.ts";
	import ProposalRow from "./proposal-row.svelte";
	import WorkOrderRow from "./work-order-row.svelte";

	/** The minutes a planner spends on a report by hand: reading, checking the unit, finding a slot. */
	const MANUAL_MINUTES = 12;

	const [queue, recent] = $derived(await Promise.all([getAssistantQueue(), getRecentWorkOrders()]));

	let scanning = $state(false);
	let checking = $state(false);
	let selected = $state<Record<string, boolean>>({});
	let slots = $state<Record<string, { engineerId: number; day: string; times: string[] } | null>>(
		{},
	);
	let approving = $state(false);

	/**
	 * The time each proposal is planned at in this batch: proposals made one by one can give one
	 * engineer the same slot twice, so another can take only a free two-hour gap.
	 */
	const plannedTimes = $derived.by(() => {
		const taken: Record<string, number[]> = {};
		const times: Record<string, string> = {};
		let planned = 0;
		for (const report of queue) {
			const slot = slots[report.number];
			if (!slot || planned >= 50) continue;
			const key = slot.engineerId + "/" + slot.day;
			const used = taken[key] ?? [];
			for (const time of slot.times) {
				const { hour, minute } = Temporal.PlainTime.from(time);
				const start = hour * 60 + minute;
				if (used.some((other) => Math.abs(other - start) < JOB_HOURS * 60)) continue;
				times[report.number] = time;
				if (selected[report.number]) {
					used.push(start);
					taken[key] = used;
					planned++;
				}
				break;
			}
		}
		return times;
	});

	const proposed = $derived(queue.filter((report) => slots[report.number] !== undefined).length);
	const ticked = $derived(
		queue.filter((report) => selected[report.number] && plannedTimes[report.number]),
	);

	async function approve() {
		const batch = ticked.flatMap((report) => {
			const slot = slots[report.number];
			return slot
				? [
						{
							number: report.number,
							day: slot.day,
							engineerId: slot.engineerId,
							time: plannedTimes[report.number],
						},
					]
				: [];
		});
		if (!batch.length) return;
		approving = true;
		let result: Awaited<ReturnType<typeof approveProposals>> | undefined;
		await ran(async () => {
			result = await approveProposals(batch);
		});
		approving = false;
		if (!result) return;
		for (const number of result.accepted) {
			delete selected[number];
			delete slots[number];
		}
		toast.success(m.orders_assistant_approved({ count: result.accepted.length }));
		if (result.refused.length) {
			toast.warning(
				[
					m.orders_assistant_refused({ numbers: result.refused.join(", ") }),
					...result.reasons,
				].join(" "),
			);
		}
	}
</script>

<PageHeader title={m.orders_assistant_title()} description={m.orders_assistant_description()} />

<div class="flex flex-col gap-6">
	<section
		class="relative overflow-hidden rounded-xl bg-sidebar p-6 text-sidebar-foreground sm:p-8"
		aria-labelledby="assistant-hero"
	>
		<div class="relative z-10 max-w-2xl">
			<span
				class="inline-flex items-center gap-2 rounded-full bg-sidebar-primary/15 px-3 py-1 text-xs font-medium text-sidebar-primary"
			>
				<SparklesIcon class="size-3.5" aria-hidden="true" />
				{m.orders_assistant_kicker()}
			</span>
			<h2 id="assistant-hero" class="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
				{m.orders_assistant_hero_title()}
			</h2>
			<p class="mt-2 text-sm opacity-80">{m.orders_assistant_hero_text()}</p>
		</div>
		<div
			class="pointer-events-none absolute -top-10 -right-10 size-64 rounded-full bg-sidebar-primary/20 blur-3xl"
		></div>
		<div
			class="pointer-events-none absolute right-24 bottom-0 size-40 rounded-full bg-info/20 blur-2xl"
		></div>
	</section>

	<ol class="grid gap-4 md:grid-cols-3">
		{#each [{ icon: TargetIcon, title: m.orders_assistant_step_scan(), text: m.orders_assistant_step_scan_text() }, { icon: SparklesIcon, title: m.orders_assistant_step_check(), text: m.orders_assistant_step_check_text() }, { icon: CheckCheckIcon, title: m.orders_assistant_step_approve(), text: m.orders_assistant_step_approve_text() }] as step, index (step.title)}
			{const Icon = $derived(step.icon)}
			<li class="rounded-xl border bg-card p-5">
				<div class="flex items-center gap-3">
					<span class="grid size-9 place-items-center rounded-md bg-primary/10 text-primary">
						<Icon class="size-4" aria-hidden="true" />
					</span>
					<span class="text-xs font-semibold text-muted-foreground">{index + 1}</span>
				</div>
				<h3 class="mt-4 text-sm font-semibold">{step.title}</h3>
				<p class="mt-1 text-xs text-muted-foreground">{step.text}</p>
			</li>
		{/each}
	</ol>

	<div class="grid gap-6 lg:grid-cols-3">
		<section class="rounded-xl border bg-card lg:col-span-2" aria-labelledby="assistant-queue">
			<header class="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
				<div>
					<h3 id="assistant-queue" class="text-sm font-semibold">
						{m.orders_assistant_queue_title()}
					</h3>
					<p class="text-xs text-muted-foreground">
						{m.orders_assistant_queue_count({ count: queue.length })}
					</p>
				</div>
				<Button onclick={() => (scanning = true)} disabled={!queue.length} data-scan>
					<ScanSearchIcon data-icon="inline-start" />
					{scanning ? m.orders_assistant_rescan() : m.orders_assistant_scan()}
				</Button>
			</header>

			{#if !queue.length}
				<p class="flex items-center gap-2 p-5 text-sm text-muted-foreground">
					<InboxIcon class="size-4" aria-hidden="true" />
					{m.orders_assistant_empty()}
				</p>
			{:else}
				<ul class="divide-y">
					{#each queue as report (report.number)}
						{#if scanning}
							<svelte:boundary>
								<ProposalRow
									{report}
									bind:selected={
										() => Boolean(selected[report.number] && plannedTimes[report.number]),
										(value) => (selected[report.number] = value)
									}
									plannedTime={plannedTimes[report.number]}
									onproposal={(slot) => (slots[report.number] = slot)}
								/>
								{#snippet pending()}
									<li class="flex items-start gap-4 p-5">
										<span class="mt-1 size-4 shrink-0 animate-pulse rounded bg-muted"></span>
										<div class="flex flex-1 flex-col gap-2">
											<p class="text-sm font-medium">{report.description}</p>
											<p class="inline-flex items-center gap-2 text-xs text-primary" data-thinking>
												<SparklesIcon class="size-3.5 animate-pulse" aria-hidden="true" />
												{m.orders_assistant_thinking()}
											</p>
										</div>
									</li>
								{/snippet}
								{#snippet failed()}
									<li class="p-5 text-sm text-muted-foreground">{report.description}</li>
								{/snippet}
							</svelte:boundary>
						{:else}
							<li class="flex items-start gap-4 p-5">
								<span class="mt-1 size-4 shrink-0 rounded border"></span>
								<div class="flex flex-col gap-1">
									<p class="text-sm font-medium">{report.description}</p>
									<p class="text-xs text-muted-foreground">
										{report.customer}{report.units.length ? ` · ${report.units.join(", ")}` : ""}
									</p>
								</div>
							</li>
						{/if}
					{/each}
				</ul>
			{/if}

			<footer class="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3">
				<p class="text-xs text-muted-foreground">
					{m.orders_assistant_selected({ count: ticked.length, total: queue.length })}
				</p>
				<Button onclick={approve} disabled={!ticked.length || approving} data-approve>
					<ListChecksIcon data-icon="inline-start" />
					{m.orders_assistant_approve()}
				</Button>
			</footer>
		</section>

		<aside class="flex flex-col gap-6">
			<section class="rounded-xl border bg-card p-5" aria-labelledby="assistant-summary">
				<h3 id="assistant-summary" class="text-sm font-semibold">{m.orders_assistant_summary()}</h3>
				<dl class="mt-4 grid grid-cols-2 gap-4">
					<div>
						<dd class="text-2xl font-semibold">{formatNumber(proposed)}</dd>
						<dt class="text-xs text-muted-foreground">{m.orders_assistant_proposed()}</dt>
					</div>
					<div>
						<dd class="text-2xl font-semibold text-primary">{formatNumber(ticked.length)}</dd>
						<dt class="text-xs text-muted-foreground">{m.orders_assistant_to_plan()}</dt>
					</div>
				</dl>
				<div class="mt-4 rounded-md bg-muted p-3">
					<p class="flex items-center gap-2 text-xs font-medium">
						<ClockIcon class="size-3.5 text-muted-foreground" aria-hidden="true" />
						{m.orders_assistant_time_saved()}
					</p>
					<p class="mt-1 text-xs text-muted-foreground">
						{m.orders_assistant_time_saved_text({
							minutes: formatNumber(Math.max(proposed, queue.length) * MANUAL_MINUTES),
						})}
					</p>
				</div>
			</section>
			<section class="rounded-xl border border-info/30 bg-info/5 p-5 text-xs">
				<h3 class="text-sm font-semibold">{m.orders_assistant_rules_title()}</h3>
				<ul class="mt-2 flex list-disc flex-col gap-1 pl-4 text-muted-foreground">
					<li>{m.orders_assistant_rule_decide()}</li>
					<li>{m.orders_assistant_rule_times()}</li>
					<li>{m.orders_assistant_rule_data()}</li>
				</ul>
			</section>
		</aside>
	</div>

	<section class="rounded-xl border bg-card" aria-labelledby="assistant-checks">
		<header class="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
			<div>
				<h3 id="assistant-checks" class="text-sm font-semibold">{m.orders_check_list_title()}</h3>
				<p class="text-xs text-muted-foreground">{m.orders_check_list_text()}</p>
			</div>
			<Button
				variant="secondary"
				onclick={() => (checking = true)}
				disabled={!recent.length || checking}
				data-check-work-orders
			>
				<ClipboardCheckIcon data-icon="inline-start" />
				{m.orders_check_list_run()}
			</Button>
		</header>
		{#if !recent.length}
			<p class="p-5 text-sm text-muted-foreground">{m.orders_check_list_empty()}</p>
		{:else}
			<ul class="divide-y">
				{#each recent as workOrder (workOrder.number)}
					{#if checking}
						<svelte:boundary>
							<WorkOrderRow {workOrder} />
							{#snippet pending()}
								<li class="flex flex-col gap-2 p-5">
									<p class="text-sm font-medium">{workOrder.number} · {workOrder.description}</p>
									<p class="inline-flex items-center gap-2 text-xs text-primary">
										<SparklesIcon class="size-3.5 animate-pulse" aria-hidden="true" />
										{m.orders_assistant_thinking()}
									</p>
								</li>
							{/snippet}
							{#snippet failed()}
								<li class="p-5 text-sm text-muted-foreground">
									{workOrder.number} · {workOrder.description}
								</li>
							{/snippet}
						</svelte:boundary>
					{:else}
						<li class="flex flex-col gap-1 p-5">
							<p class="text-sm font-medium">{workOrder.number} · {workOrder.description}</p>
							<p class="text-xs text-muted-foreground">{workOrder.customer}</p>
						</li>
					{/if}
				{/each}
			</ul>
		{/if}
	</section>
</div>
