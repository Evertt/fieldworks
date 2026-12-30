<!--
	@component
	The work order check of a done order ("AI-controle werkbon"), on its page: the verdict, the points
	it flags with a reason each, the booked hours against the usual ones, what the order costs, and
	the proposed follow-up. "Create follow-up order" makes it a repair quote for the same customer and
	units (the description editable first) and opens it; nothing happens without the planner's click.
	Renders nothing for an order that isn't done. Load it in an `ErrorBoundary` with a `pending`
	snippet: the model takes a few seconds, and the page shouldn't wait for it.
-->
<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import ClipboardPlusIcon from "@lucide/svelte/icons/clipboard-plus";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";
	import { toast } from "svelte-sonner";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { formatCents, formatNumber, label } from "#lib/i18n/index.ts";

	import { orderPriorityDisplay } from "../display.ts";
	import OrderLink from "../ui/order-link.svelte";
	import WorkPerformed from "../ui/work-performed.svelte";
	import { verdictDisplay } from "./verdicts.ts";
	import { createFollowUp, getWorkCheck } from "./work-check.remote.ts";

	let { number, workPerformed }: { number: string; workPerformed: string | null } = $props();

	const check = $derived(await getWorkCheck(number));

	const topics = {
		hours: () => m.orders_check_topic_hours(),
		costs: () => m.orders_check_topic_costs(),
		followUp: () => m.orders_check_topic_follow_up(),
		record: () => m.orders_check_topic_record(),
	};

	// The proposal's description, which the planner may change before creating the order.
	let edited = $state<string | undefined>();
	const description = $derived(edited ?? check?.followUp?.description ?? "");
	let creating = $state(false);

	async function create() {
		if (!check?.followUp) return;
		creating = true;
		let created: { number: string } | undefined;
		const done = await ran(async () => {
			created = await createFollowUp({
				number,
				description,
				priority: check.followUp!.priority,
			});
		}, m.orders_check_follow_up_failed());
		creating = false;
		if (done && created) {
			toast.success(m.orders_check_follow_up_created({ number: created.number }));
			await goto(resolve("/(app)/orders/[number]", { number: created.number }));
		}
	}
</script>

{#if check}
	<Card.Root data-work-check={check.source} data-verdict={check.verdict}>
		<Card.Header>
			<Card.Title class="flex items-center gap-2">
				<SparklesIcon class="size-4 text-info" aria-hidden="true" />
				{m.orders_check_title()}
			</Card.Title>
			<Card.Description>
				{check.source === "claude" ? m.orders_check_by_claude() : m.orders_check_by_rules()}
			</Card.Description>
			<Card.Action>
				<EnumBadge display={verdictDisplay} value={check.verdict} />
			</Card.Action>
		</Card.Header>
		<Card.Content class="flex flex-col gap-4 text-sm">
			<WorkPerformed text={workPerformed} />
			{#if check.summary}
				<p>{check.summary}</p>
			{/if}

			{#if check.points.length}
				<ul class="flex flex-col gap-2" aria-label={m.orders_check_points()}>
					{#each check.points as point, i (i)}
						<li class="flex flex-wrap items-start gap-2" data-check-point={point.topic}>
							<Badge variant={verdictDisplay[point.verdict].tone}>{topics[point.topic]()}</Badge>
							<span class="min-w-0 flex-1">{point.reason}</span>
						</li>
					{/each}
				</ul>
			{:else if !check.requested.length}
				<p class="text-muted-foreground">{m.orders_check_nothing()}</p>
			{/if}

			<dl class="grid gap-x-6 gap-y-2 sm:grid-cols-2">
				<div>
					<dt class="text-muted-foreground">{m.orders_check_hours()}</dt>
					<dd class="mt-1">
						<span class="font-medium tabular-nums">
							{m.orders_check_hours_value({ hours: formatNumber(check.hours.booked) })}
						</span>
						<span class="text-muted-foreground">
							·
							{#if check.hours.expected}
								{m.orders_check_hours_usual({
									hours: formatNumber(check.hours.expected),
									count: String(check.hours.sample),
								})}
							{:else}
								{m.orders_check_hours_no_sample()}
							{/if}
						</span>
					</dd>
				</div>
				<div>
					<dt class="text-muted-foreground">{m.orders_check_costs()}</dt>
					<dd class="mt-1 flex flex-col gap-0.5 tabular-nums" data-check-costs>
						<span class="flex justify-between gap-4">
							<span>
								{m.orders_check_labour({ hours: formatNumber(check.costs.laborHours) })}
							</span>
							<span>{formatCents(check.costs.labor)}</span>
						</span>
						{#each [...check.costs.other, ...check.costs.adjustments] as line, i (i)}
							<span class="flex justify-between gap-4">
								<span>{line.label}</span>
								<span>{formatCents(line.amount)}</span>
							</span>
						{/each}
						<span class="flex justify-between gap-4 border-t pt-0.5 font-medium">
							<span>{m.orders_check_total()}</span>
							<span>{formatCents(check.costs.total)}</span>
						</span>
					</dd>
				</div>
			</dl>

			{#if check.requested.length}
				<section class="flex flex-col gap-2" data-check-requested>
					<h3 class="font-medium">{m.orders_follow_requested()}</h3>
					{#each check.requested as request (request.number)}
						<div class="wrap-anywhere">
							<OrderLink number={request.number} /> · {label("orderStatus", request.status)}
							<p>
								{[
									request.serial,
									request.finding?.text,
									request.finding?.remark ?? request.description,
								]
									.filter(Boolean)
									.join(" · ")}
							</p>
						</div>
					{/each}
				</section>
			{/if}
			{#if check.followUp}
				<div
					class="flex flex-col gap-2 rounded-lg border border-info/30 bg-info/5 p-3"
					data-follow-up
				>
					<div class="flex flex-wrap items-center justify-between gap-2">
						<p class="font-medium">{m.orders_check_follow_up()}</p>
						<EnumBadge display={orderPriorityDisplay} value={check.followUp.priority} />
					</div>
					<Textarea
						aria-label={m.orders_check_follow_up_description()}
						value={description}
						oninput={(event) => (edited = event.currentTarget.value)}
						rows={3}
					/>
					{#if check.followUp.parts.length}
						<p>
							<span class="text-muted-foreground">{m.orders_check_parts()}:</span>
							{check.followUp.parts.join(", ")}
						</p>
					{/if}
					<div>
						<Button variant="secondary" disabled={creating || !description.trim()} onclick={create}>
							<ClipboardPlusIcon data-icon="inline-start" />
							{m.orders_check_follow_up_create()}
						</Button>
					</div>
				</div>
			{/if}
		</Card.Content>
	</Card.Root>
{/if}
