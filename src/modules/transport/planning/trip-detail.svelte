<!--
	@component
	The selected trip's detail (Figuur 3, right): customer, driver, vehicle, load, revenue and cost,
	status, and its stops in order with what's loaded or unloaded, when, and the proof of delivery.
-->
<script lang="ts">
	import CircleIcon from "@lucide/svelte/icons/circle";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";

	import DetailItem from "#lib/components/detail-item.svelte";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { formatCents, formatTime } from "#lib/i18n/format.ts";
	import { executionDisplay, tripStatusDisplay } from "#modules/transport/display.ts";
	import { transportLabels } from "#modules/transport/labels.ts";
	import type { Execution, StopKind, TripStatus } from "#modules/transport/model.ts";

	let {
		trip,
	}: {
		trip: {
			number: string;
			customer: string;
			status: TripStatus;
			driver: string | null;
			vehicle: string | null;
			execution: Execution;
			carrier: string | null;
			pallets: number;
			reference: string | null;
			revenueCents: number;
			costCents: number;
			stops: {
				id: number;
				kind: StopKind;
				name: string;
				address: string | null;
				plannedAt: Temporal.Instant;
				pallets: number;
				arrivedAt: Temporal.Instant | null;
				podName: string | null;
			}[];
		} | null;
	} = $props();
</script>

<div class="flex flex-col gap-4" data-trip-detail={trip?.number}>
	<Card.Root>
		<Card.Header>
			<Card.Description>{m.transport_trip_detail()}</Card.Description>
			<Card.Title class="font-mono text-xl">{trip?.number ?? "—"}</Card.Title>
			{#if trip}
				<Card.Action>
					<EnumBadge display={tripStatusDisplay} value={trip.status} />
				</Card.Action>
			{/if}
		</Card.Header>
		{#if trip}
			<Card.Content>
				<dl class="grid grid-cols-2 gap-3 text-sm">
					<DetailItem label={m.transport_customer()}>{trip.customer}</DetailItem>
					<DetailItem label={m.transport_reference()}>{trip.reference ?? "—"}</DetailItem>
					<DetailItem label={m.transport_driver()}>
						{trip.driver ?? trip.carrier ?? m.transport_unassigned()}
					</DetailItem>
					<DetailItem label={m.transport_vehicle()}>{trip.vehicle ?? "—"}</DetailItem>
					<DetailItem label={m.transport_load()}>
						{m.transport_pallets_count({ count: String(trip.pallets) })}
					</DetailItem>
					<DetailItem label={m.transport_execution()}>
						<EnumBadge display={executionDisplay} value={trip.execution} />
					</DetailItem>
					<DetailItem label={m.transport_revenue_cost()}>
						{formatCents(trip.revenueCents)} / {formatCents(trip.costCents)}
					</DetailItem>
				</dl>
			</Card.Content>
		{/if}
	</Card.Root>

	{#if trip}
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.transport_stops()}</Card.Title>
			</Card.Header>
			<Card.Content>
				<ol class="flex flex-col gap-3">
					{#each trip.stops as stop (stop.id)}
						<li class="flex gap-3 text-sm">
							{#if stop.arrivedAt}
								<CircleCheckIcon class="mt-0.5 size-4 shrink-0 text-success" />
							{:else}
								<CircleIcon class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
							{/if}
							<div class="flex flex-col">
								<span class="font-medium">{stop.name}</span>
								<span class="text-xs text-muted-foreground">
									{formatTime(stop.plannedAt)} · {transportLabels.label("stopKind", stop.kind)} ·
									{m.transport_pallets_count({ count: String(stop.pallets) })}
								</span>
								{#if stop.podName}
									<span class="text-xs text-success">
										{m.transport_pod_signed({ name: stop.podName })}
									</span>
								{/if}
							</div>
						</li>
					{/each}
				</ol>
			</Card.Content>
		</Card.Root>
	{/if}
</div>
