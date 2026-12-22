<!--
	@component
	The trip planning (Figuur 3): the day's KPI tiles, a notice per trip without a driver, the AI load
	planning (fixed code proposes, the rules check, the planner approves each proposal), the day's
	timeline per driver with the unassigned trips below, and the selected trip's detail with its
	stops.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import CircleAlertIcon from "@lucide/svelte/icons/circle-alert";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import ListChecksIcon from "@lucide/svelte/icons/list-checks";
	import RouteIcon from "@lucide/svelte/icons/route";
	import TruckIcon from "@lucide/svelte/icons/truck";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import Callout from "#lib/components/callout.svelte";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import SegmentedNav from "#lib/components/segmented-nav.svelte";
	import StatTile from "#lib/components/stat-tile.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { formatLongDay, formatNumber } from "#lib/i18n/format.ts";
	import { tripStatusDisplay } from "#modules/transport/display.ts";
	import { getPlanning } from "#modules/transport/transport.remote.ts";
	import TransportHeader from "#modules/transport/ui/transport-header.svelte";

	import LoadProposals from "./load-proposals.svelte";
	import Timeline from "./timeline.svelte";
	import TripDetail from "./trip-detail.svelte";

	const today = currentDay();
	const tomorrow = today.add({ days: 1 });
	const dayParam = $derived(page.url.searchParams.get("day") ?? today.toString());
	const planning = $derived(await getPlanning(dayParam));
	refreshOnActivity(() => getPlanning(dayParam).refresh(), { types: ["transport_trip"] });

	let selected = $state<string | null>(null);
	const selectedNumber = $derived(
		selected ?? page.url.searchParams.get("trip") ?? planning.trips[0]?.number ?? null,
	);
	const trip = $derived(planning.trips.find((each) => each.number === selectedNumber) ?? null);
	const unassigned = $derived(planning.trips.filter((each) => each.unassigned));

	const base = resolve("/(app)/(modules)/transport/planning");
	const days = $derived([
		{
			label: m.transport_today(),
			href: `${base}?day=${today.toString()}`,
			current: dayParam === today.toString(),
		},
		{
			label: m.transport_tomorrow(),
			href: `${base}?day=${tomorrow.toString()}`,
			current: dayParam === tomorrow.toString(),
		},
	]);
</script>

<div class="flex flex-col gap-6">
	<TransportHeader
		current="planning"
		title={m.transport_planning_title()}
		description={m.transport_planning_description({ day: formatLongDay(planning.day) })}
	/>

	<SegmentedNav label={m.transport_planning_day()} items={days} class="self-start" />

	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<StatTile
			layout="card"
			icon={RouteIcon}
			label={m.transport_kpi_trips()}
			value={formatNumber(planning.figures.total)}
			detail={m.transport_kpi_done({ count: String(planning.figures.done) })}
		/>
		<StatTile
			layout="card"
			icon={TruckIcon}
			tone="success"
			label={m.transport_kpi_on_the_way()}
			value={formatNumber(planning.figures.onTheWay)}
			detail={m.transport_kpi_on_the_way_detail()}
		/>
		<StatTile
			layout="card"
			icon={ClockIcon}
			tone="warning"
			label={m.transport_kpi_delayed()}
			value={formatNumber(planning.figures.delayed)}
			detail={m.transport_kpi_delayed_detail()}
		/>
		<StatTile
			layout="card"
			icon={CircleAlertIcon}
			tone={planning.figures.unassigned ? "danger" : "neutral"}
			label={m.transport_kpi_unassigned()}
			value={formatNumber(planning.figures.unassigned)}
			detail={m.transport_kpi_unassigned_detail()}
		/>
	</div>

	{#each unassigned as each (each.id)}
		<Callout tone="warning" icon={CircleAlertIcon}>
			{m.transport_planning_no_driver({ trip: each.number })}
		</Callout>
	{/each}

	<div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
		<div class="flex min-w-0 flex-col gap-4">
			<LoadProposals day={dayParam} hasOpen={unassigned.length > 0} />
			<Timeline
				trips={planning.trips}
				drivers={planning.drivers}
				selected={selectedNumber}
				onselect={(number) => (selected = number)}
			/>
			<Card.Root>
				<Card.Header>
					<Card.Title class="flex items-center gap-2">
						<ListChecksIcon class="size-4" />
						{m.transport_planning_trips()}
					</Card.Title>
				</Card.Header>
				<Card.Content>
					<ul class="divide-y text-sm">
						{#each planning.trips as each (each.id)}
							<li>
								<button
									type="button"
									class="grid w-full grid-cols-[6rem_minmax(0,1fr)_7rem_6rem_6rem] items-center gap-3 py-2 text-left hover:bg-muted/50"
									onclick={() => (selected = each.number)}
								>
									<span class="font-mono font-medium">{each.number}</span>
									<span class="truncate"
										>{each.customer} · {each.driver ?? m.transport_unassigned()}</span
									>
									<span class="font-mono text-muted-foreground">{each.vehicle ?? "—"}</span>
									<span class="text-muted-foreground tabular-nums">
										{m.transport_km({ km: formatNumber(each.loadedKm) })}
									</span>
									<EnumBadge display={tripStatusDisplay} value={each.status} />
								</button>
							</li>
						{/each}
					</ul>
				</Card.Content>
			</Card.Root>
		</div>
		<TripDetail {trip} />
	</div>
</div>
