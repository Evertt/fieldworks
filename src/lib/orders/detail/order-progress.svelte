<!--
	@component
	How far an order is, at the top of its page: its steps, who does it and when, and the one button
	for what comes next. That button is the page's (`children`: accepting a report) or a module's
	(`orders.next`: planning it, invoicing it). Nothing for a cancelled order.
-->
<script lang="ts">
	import CalendarIcon from "@lucide/svelte/icons/calendar";
	import UserIcon from "@lucide/svelte/icons/user";
	import type { Snippet } from "svelte";

	import { getTenantModules } from "#lib/auth/session.remote.ts";
	import StepMark from "#lib/components/step-mark.svelte";
	import { stepLabel } from "#lib/components/steps.ts";
	import { EngineerLink } from "#lib/engineers/components.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatDateTime } from "#lib/i18n/index.ts";
	import { type AppModule, modules } from "#lib/modules/manifests.ts";

	import { orderStatusDisplay } from "../display.ts";
	import { next } from "../extensions.ts";
	import type { getOrder } from "../order.remote.ts";
	import { progressSteps } from "./progress.ts";

	let {
		order,
		children,
	}: {
		order: Pick<
			Awaited<ReturnType<typeof getOrder>>["order"],
			"id" | "number" | "status" | "engineer" | "scheduledFor"
		>;
		/** The page's own button for the next step. */
		children?: Snippet;
	} = $props();

	const enabled = $derived(await getTenantModules());
	const invoices = $derived(
		modules.some(
			({ id, orderStatuses }: AppModule) =>
				orderStatuses?.includes("invoiced") && enabled.includes(id),
		),
	);
	const steps = $derived(progressSteps(order.status, invoices));
</script>

{#if steps.length}
	<Card.Root class="@container print:hidden" data-order-steps>
		<Card.Content class="flex flex-col gap-5">
			<ol class="flex" aria-label={m.orders_progress()}>
				{#each steps as step, i (step.key)}
					<li
						class="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center"
						data-step={step.key}
						data-state={step.state}
						aria-current={step.state === "current" ? "step" : undefined}
					>
						{#if i > 0}
							<!-- The line from the step before: solid behind the order, dashed ahead of it. -->
							<span
								class={[
									"absolute top-3 right-[calc(50%+1rem)] left-[calc(-50%+1rem)] -translate-y-1/2 border-t-2",
									step.state === "upcoming" ? "border-dashed border-border" : "border-primary",
								]}
								aria-hidden="true"
							></span>
						{/if}
						<StepMark state={step.state} />
						<!-- Where there's no room for five names, the one that matters. -->
						<span
							class={[
								"px-1 text-xs @lg:text-sm",
								step.state === "current"
									? "font-medium whitespace-nowrap"
									: "text-muted-foreground @max-lg:sr-only",
							]}
						>
							{orderStatusDisplay[step.status].label}
							<span class="sr-only">({stepLabel(step.state)})</span>
						</span>
					</li>
				{/each}
			</ol>
			<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t pt-4">
				<div class="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
					<span class="flex items-center gap-2" data-progress-engineer>
						<UserIcon class="size-4 text-muted-foreground" aria-hidden="true" />
						{#if order.engineer}
							<EngineerLink
								id={order.engineer.id}
								name={order.engineer.name}
								class="font-medium underline-offset-4 hover:underline"
							/>
						{:else}
							<span class="text-muted-foreground">{m.orders_progress_unassigned()}</span>
						{/if}
					</span>
					<span class="flex items-center gap-2 tabular-nums" data-progress-date>
						<CalendarIcon class="size-4 text-muted-foreground" aria-hidden="true" />
						{#if order.scheduledFor}
							{formatDateTime(order.scheduledFor)}
						{:else}
							<span class="text-muted-foreground">{m.orders_progress_no_date()}</span>
						{/if}
					</span>
				</div>
				<div class="flex flex-wrap gap-2 not-has-[button,a]:hidden" data-next-step>
					{@render children?.()}
					<ExtensionSlot
						point={next}
						props={{ number: order.number, id: order.id, status: order.status }}
						notice="inline"
					/>
				</div>
			</div>
		</Card.Content>
	</Card.Root>
{/if}
