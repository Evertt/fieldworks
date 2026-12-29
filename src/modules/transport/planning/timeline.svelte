<!--
	@component
	The day's timeline (05:00–20:00): a row per driver with their trips as bars, coloured by status,
	and a row of the trips without a driver (dashed). A bar selects its trip.
-->
<script lang="ts">
	import { getTimeZone } from "#lib/dates.ts";
	import { cn } from "#lib/utils.ts";
	import type { TripStatus } from "#modules/transport/model.ts";

	interface Trip {
		id: number;
		number: string;
		customer: string;
		status: TripStatus;
		driverId: number | null;
		unassigned: boolean;
		startsAt: Temporal.Instant;
		endsAt: Temporal.Instant;
	}

	let {
		trips,
		drivers,
		selected,
		onselect,
	}: {
		trips: Trip[];
		drivers: { id: number; name: string }[];
		selected: string | null;
		onselect: (number: string) => void;
	} = $props();

	const FROM = 5;
	const TO = 20;
	const hours = Array.from({ length: (TO - FROM) / 2 + 1 }, (_, i) => FROM + i * 2);

	/** Where a moment is on the axis, in percent. */
	const position = (moment: Temporal.Instant) => {
		const time = moment.toZonedDateTimeISO(getTimeZone());
		const hour = time.hour + time.minute / 60;
		return Math.min(100, Math.max(0, ((hour - FROM) / (TO - FROM)) * 100));
	};

	const barClass: Record<TripStatus, string> = {
		planned: "bg-info/80 text-white",
		on_the_way: "bg-success/80 text-white",
		delayed: "bg-warning/90 text-white",
		done: "bg-muted-foreground/40 text-foreground",
	};

	const rows = $derived([
		...drivers.map((driver) => ({
			key: `driver-${driver.id}`,
			label: driver.name,
			trips: trips.filter((trip) => trip.driverId === driver.id),
			open: false,
		})),
		{
			key: "unassigned",
			label: m.transport_unassigned(),
			trips: trips.filter((trip) => trip.unassigned),
			open: true,
		},
	]);
</script>

<Card.Root data-timeline>
	<Card.Header>
		<Card.Title>{m.transport_planning_timeline()}</Card.Title>
	</Card.Header>
	<Card.Content class="flex flex-col gap-2">
		<div class="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 text-xs text-muted-foreground">
			<span></span>
			<div class="relative h-4">
				{#each hours as hour (hour)}
					<span
						class="absolute -translate-x-1/2 tabular-nums"
						style:left="{((hour - FROM) / (TO - FROM)) * 100}%"
					>
						{String(hour).padStart(2, "0")}:00
					</span>
				{/each}
			</div>
		</div>
		{#each rows as row (row.key)}
			<div class="grid grid-cols-[9rem_minmax(0,1fr)] items-center gap-3">
				<span class={cn("truncate text-sm", row.open && "font-medium text-warning")}
					>{row.label}</span
				>
				<div class="relative h-8 rounded-md bg-muted/40">
					{#each row.trips as trip (trip.id)}
						{const left = $derived(position(trip.startsAt))}
						{const width = $derived(Math.max(4, position(trip.endsAt) - left))}
						<button
							type="button"
							class={cn(
								"absolute top-1 bottom-1 truncate rounded px-2 text-left text-xs font-medium",
								row.open
									? "border border-dashed border-warning bg-warning/10 text-warning"
									: barClass[trip.status],
								selected === trip.number && "ring-2 ring-ring ring-offset-1",
							)}
							style:left="{left}%"
							style:width="{width}%"
							onclick={() => onselect(trip.number)}
							data-trip-bar={trip.number}
						>
							{trip.number} · {trip.customer}
						</button>
					{/each}
				</div>
			</div>
		{/each}
	</Card.Content>
</Card.Root>
