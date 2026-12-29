<!--
	@component
	The transport overview (Figuur 1): today's KPIs, the vehicles with their trip and load, the
	recent trips, and the warehouse's capacity per zone. Planned stops, not live vehicle tracking
	(telematics isn't connected).
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import GaugeIcon from "@lucide/svelte/icons/gauge";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import RouteIcon from "@lucide/svelte/icons/route";
	import TimerIcon from "@lucide/svelte/icons/timer";
	import TruckIcon from "@lucide/svelte/icons/truck";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import StatTile from "#lib/components/stat-tile.svelte";
	import { formatNumber, formatPercent, formatTime } from "#lib/i18n/format.ts";
	import { tripStatusDisplay } from "#modules/transport/display.ts";
	import { getOverview } from "#modules/transport/transport.remote.ts";
	import TransportHeader from "#modules/transport/ui/transport-header.svelte";

	const overview = $derived(await getOverview());
	refreshOnActivity(() => getOverview().refresh(), {
		types: ["transport_trip", "transport_pallet"],
	});
	const planning = resolve("/(app)/(modules)/transport/planning");
</script>

<div class="flex flex-col gap-6">
	<TransportHeader
		current="overview"
		title={m.transport_overview_title()}
		description={m.transport_overview_description()}
	>
		{#snippet actions()}
			<Button href={resolve("/(app)/(modules)/transport/intake")}>
				<PlusIcon data-icon="inline-start" />
				{m.transport_new_trip()}
			</Button>
		{/snippet}
	</TransportHeader>

	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<StatTile
			layout="card"
			icon={RouteIcon}
			label={m.transport_kpi_total_trips()}
			value={formatNumber(overview.figures.trips)}
			detail={m.transport_kpi_planned({ count: String(overview.figures.planned) })}
		/>
		<StatTile
			layout="card"
			icon={TruckIcon}
			tone="info"
			label={m.transport_kpi_active()}
			value={formatNumber(overview.figures.active)}
			detail={m.transport_kpi_delayed_count({ count: String(overview.figures.delayed) })}
		/>
		<StatTile
			layout="card"
			icon={GaugeIcon}
			tone="brand"
			label={m.transport_kpi_loaded_km()}
			value={formatPercent(
				overview.figures.drivenKm
					? Math.round((overview.figures.loadedKm / overview.figures.drivenKm) * 1000) / 10
					: 0,
				{ basis: "percent" },
			)}
			detail={m.transport_kpi_loaded_km_detail({
				loaded: formatNumber(overview.figures.loadedKm),
				driven: formatNumber(overview.figures.drivenKm),
			})}
		/>
		<StatTile
			layout="card"
			icon={TimerIcon}
			tone="success"
			label={m.transport_kpi_on_time()}
			value={formatPercent(Math.round(overview.figures.onTime * 1000) / 10, { basis: "percent" })}
			detail={m.transport_kpi_on_time_detail()}
		/>
	</div>

	<div class="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.transport_recent_trips()}</Card.Title>
				<Card.Description>{m.transport_recent_trips_text()}</Card.Description>
			</Card.Header>
			<Card.Content>
				<ul class="divide-y text-sm">
					{#each overview.trips as trip (trip.id)}
						<li>
							<a
								href="{planning}?trip={encodeURIComponent(trip.number)}"
								class="grid grid-cols-[5.5rem_minmax(0,1fr)_3.5rem_minmax(0,0.8fr)_6rem] items-center gap-3 py-2 hover:bg-muted/50"
							>
								<span class="font-mono font-medium text-primary">{trip.number}</span>
								<span class="truncate">{trip.stops.at(-1)?.name ?? trip.customer}</span>
								<span class="text-muted-foreground tabular-nums">{formatTime(trip.endsAt)}</span>
								<span class="truncate text-muted-foreground">
									{trip.driver ?? trip.carrier ?? m.transport_unassigned()}
								</span>
								<EnumBadge display={tripStatusDisplay} value={trip.status} />
							</a>
						</li>
					{/each}
				</ul>
				{#if !overview.trips.length}
					<Empty.Root>
						<Empty.Header>
							<Empty.Media variant="icon"><RouteIcon /></Empty.Media>
							<Empty.Title>{m.transport_no_trips()}</Empty.Title>
							<Empty.Description>{m.transport_no_trips_text()}</Empty.Description>
						</Empty.Header>
					</Empty.Root>
				{/if}
			</Card.Content>
		</Card.Root>

		<div class="flex flex-col gap-4">
			<Card.Root>
				<Card.Header>
					<Card.Title>{m.transport_vehicles()}</Card.Title>
				</Card.Header>
				<Card.Content>
					<ul class="divide-y text-sm">
						{#each overview.vehicles as vehicle (vehicle.id)}
							<li class="flex items-center justify-between gap-3 py-2">
								<div class="flex flex-col">
									<span class="font-mono font-medium">{vehicle.plate}</span>
									<span class="text-xs text-muted-foreground">
										{vehicle.model} ·
										{m.transport_places_taken({
											taken: String(vehicle.trip?.pallets ?? 0),
											places: String(vehicle.palletPlaces),
										})}
									</span>
								</div>
								{#if vehicle.trip}
									<EnumBadge display={tripStatusDisplay} value={vehicle.trip.status} />
								{:else}
									<Badge variant="neutral">{m.transport_vehicle_free()}</Badge>
								{/if}
							</li>
						{:else}
							<li class="text-muted-foreground">{m.transport_no_vehicles()}</li>
						{/each}
					</ul>
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Title>{m.transport_warehouse_capacity()}</Card.Title>
				</Card.Header>
				<Card.Content class="flex flex-col gap-3">
					{#each overview.zones as zone (zone.zone)}
						{const share = $derived(zone.total ? zone.taken / zone.total : 0)}
						<div class="flex flex-col gap-1">
							<div class="flex justify-between text-sm">
								<span>{m.transport_zone({ zone: zone.zone })}</span>
								<span class="tabular-nums"
									>{formatPercent(Math.round(share * 100), { basis: "percent" })}</span
								>
							</div>
							<div class="h-2 overflow-hidden rounded-full bg-muted">
								<div class="h-full rounded-full bg-primary" style:width="{share * 100}%"></div>
							</div>
						</div>
					{:else}
						<p class="text-sm text-muted-foreground">{m.transport_no_zones()}</p>
					{/each}
				</Card.Content>
			</Card.Root>
		</div>
	</div>
</div>
