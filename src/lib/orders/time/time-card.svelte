<!--
	@component
	The time registered on an order, on its page in the office and in the engineer portal, with a
	dialog to register more (`canAdd`) or change an entry the viewer may change. A new entry starts
	with what's known of the visit (`suggestEntry()`) and its travel (`TravelProposal`), so the
	engineer mostly has to agree. With `engineers` (the office) it also asks who worked, and takes a
	correction.
-->
<script lang="ts">
	import ClockIcon from "@lucide/svelte/icons/clock";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import { formatDate, formatMinutes } from "#lib/i18n/index.ts";

	import type { TimeEntry } from "../server/work-record.ts";
	import type { EstimateJourney } from "./estimates.svelte.ts";
	import type { Journey, JourneyMatch } from "./journey.ts";
	import type { TravelDay } from "./return.ts";
	import TimeDialog from "./time-dialog.svelte";
	import { TimeEntryDraft } from "./time-entry.svelte.ts";
	import TimeTable from "./time-table.svelte";
	import { deleteOrderTime } from "./time.remote.ts";
	import { type labourBasis, previewLabour, type Visit } from "./time.ts";

	let {
		order,
		entries,
		visit = { departedAt: null, startedAt: null, completedAt: null },
		travelDay,
		loadJourney,
		estimateJourney,
		match,
		owner,
		canAdd,
		engineers,
		size = "default",
	}: {
		order: { id: number; engineerId: number | null; laborHours: number };
		entries: readonly TimeEntry[];
		visit?: Visit;
		travelDay?: TravelDay | null;
		loadJourney?: () => { current: Journey | undefined; error: unknown };
		estimateJourney?: EstimateJourney;
		match?: JourneyMatch;
		owner?: string | null;
		canAdd: boolean;
		/** For the office: who may have worked. */
		engineers?: readonly { id: number; name: string }[];
		/** `lg` for the engineer portal's large buttons on a phone. */
		size?: "default" | "lg";
	} = $props();

	/** The entry in the dialog, or in the engineer's review before they complete the job. */
	export const entry = new TimeEntryDraft({
		order: () => order,
		orderId: () => order.id,
		entries: () => entries,
		visit: () => visit,
		travelDay: () => travelDay,
		loadJourney: () => loadJourney,
		estimateJourney: () => estimateJourney,
		match: () => match,
		owner: () => owner,
		office: () => !!engineers,
	});

	let removing = $state.raw<TimeEntry | null>(null);
	let removeOpen = $state(false);
	let basis = $state.raw<ReturnType<typeof labourBasis>>();
</script>

<Card.Root data-time-card>
	<Card.Header>
		<Card.Title>{m.orders_time_title()}</Card.Title>
		<Card.Description>{m.orders_time_description()}</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if entries.length || order.laborHours}
			<TimeTable {entries} {actions} laborHours={order.laborHours} />
		{:else}
			<p class="text-sm text-muted-foreground">{m.orders_time_none()}</p>
		{/if}
		{#if canAdd}
			<div>
				<Button
					variant="outline"
					{size}
					class={size === "lg" ? "h-12 w-full" : undefined}
					onclick={entry.add}
					data-start
				>
					<ClockIcon data-icon="inline-start" />
					{m.orders_time_add()}
				</Button>
			</div>
		{/if}
	</Card.Content>
</Card.Root>

{#snippet actions(row: TimeEntry)}
	{#if engineers && row.outboundAllocation === "review"}
		<p class="max-w-56 text-sm font-medium">{m.orders_trip_review()}</p>
	{/if}
	{#if canAdd && row.changeable}
		<div class="-my-1.5 flex">
			<Button
				variant="ghost"
				size="icon"
				aria-label={m.orders_time_edit({ day: formatDate(row.day) })}
				onclick={() => entry.change(row)}
			>
				<PencilIcon />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				aria-label={m.orders_time_delete({ day: formatDate(row.day) })}
				onclick={() => {
					basis = entry.latest;
					removing = row;
					removeOpen = true;
				}}
			>
				<Trash2Icon />
			</Button>
		</div>
	{/if}
{/snippet}

<TimeDialog {entry} orderId={order.id} {engineers} />

<ConfirmDialog
	bind:open={removeOpen}
	form={deleteOrderTime}
	hidden={{
		laborBasis: basis?.key,
		version: removing ? String(removing.version) : undefined,
		id: removing ? String(removing.id) : undefined,
	}}
	title={m.orders_time_delete_title()}
	description={m.orders_time_delete_description({
		worker: removing?.worker ?? "",
		day: removing ? formatDate(removing.day) : "",
	}) +
		(basis && removing
			? " " +
				m.orders_time_change({
					before: formatMinutes(basis.minutes),
					after: formatMinutes(previewLabour(basis, removing, undefined).minutes),
				})
			: "")}
	confirmLabel={m.common_delete()}
	confirmIcon={Trash2Icon}
	destructive
	done={m.orders_time_deleted()}
/>
