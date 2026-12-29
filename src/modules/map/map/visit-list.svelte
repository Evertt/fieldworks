<!--
	@component
	The day's visits beside the map, by who goes there (a visit without anyone last): choosing one shows
	its pin. A visit whose site isn't on the map yet has a button to put it there; one that is, to move
	its pin once it's chosen.
-->
<script lang="ts">
	import MapPinIcon from "@lucide/svelte/icons/map-pin";
	import MapPinPlusIcon from "@lucide/svelte/icons/map-pin-plus";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { siteAddressLine } from "#lib/customers/index.ts";
	import { EngineerLink } from "#lib/engineers/components.ts";
	import { formatTime } from "#lib/i18n/index.ts";
	import { OrderLink } from "#lib/orders/components.ts";
	import { dayOfJob, orderStatusDisplay } from "#lib/orders/index.ts";
	import { cn } from "#lib/utils.ts";

	import type { getMap } from "../map.remote.ts";
	import { isPlaced } from "../place.ts";

	type Visit = Awaited<ReturnType<typeof getMap>>["visits"][number];

	let {
		visits,
		day,
		chosen,
		onchoose,
		onplace,
	}: {
		visits: Visit[];
		day: Temporal.PlainDate;
		/** Whether the visit is at the chosen pin. */
		chosen: (visit: Visit) => boolean;
		onchoose: (visit: Visit) => void;
		/** Puts the visit's site on the map, or moves it; none if this device has no map. */
		onplace?: (visit: Visit) => void;
	} = $props();

	const groups = $derived.by(() => {
		const byWorker = Map.groupBy(visits, (visit) => visit.crew[0]?.id ?? null);
		return [...byWorker]
			.map(([id, own]) => ({ id, name: own[0].crew[0]?.name ?? "", visits: own }))
			.sort(
				(a, b) => Number(a.id === null) - Number(b.id === null) || a.name.localeCompare(b.name),
			);
	});
</script>

<div class="flex flex-col gap-5">
	{#each groups as group (group.id)}
		<section class="flex flex-col gap-2">
			<h2 class="text-sm font-medium">
				{#if group.id === null}
					{m.map_nobody()}
				{:else}
					<EngineerLink id={group.id} name={group.name} />
				{/if}
			</h2>
			<ul class="divide-y rounded-lg border">
				{#each group.visits as visit (visit.id)}
					{const placed = $derived(isPlaced(visit.site))}
					<li
						class={cn("flex flex-col gap-1 p-3 text-sm", chosen(visit) && "bg-accent")}
						aria-current={chosen(visit) || undefined}
						data-visit={visit.number}
					>
						<div class="flex items-center justify-between gap-2">
							<span class="text-muted-foreground tabular-nums">
								{[visit.scheduledFor && formatTime(visit.scheduledFor), dayOfJob(visit, day)]
									.filter(Boolean)
									.join(" · ")}
							</span>
							<EnumBadge display={orderStatusDisplay} value={visit.status} />
						</div>
						<p class="font-medium">{visit.customer.name}</p>
						{#if visit.site}
							<p class="text-muted-foreground">{siteAddressLine(visit.site)}</p>
						{/if}
						<!-- The first is the group's. -->
						{#if visit.crew.length > 1}
							<p class="text-muted-foreground">
								{m.map_with({
									names: visit.crew
										.slice(1)
										.map((one) => one.name)
										.join(", "),
								})}
							</p>
						{/if}
						<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
							<OrderLink number={visit.number} />
							{#if placed}
								<Button
									variant="ghost"
									size="sm"
									aria-label={m.map_show_visit({ number: visit.number })}
									onclick={() => onchoose(visit)}
								>
									<MapPinIcon data-icon="inline-start" />
									{m.map_show()}
								</Button>
								{#if onplace && chosen(visit)}
									<Button
										variant="ghost"
										size="sm"
										aria-label={m.map_move_visit({ number: visit.number })}
										onclick={() => onplace(visit)}
									>
										{m.map_move_pin()}
									</Button>
								{/if}
							{:else if visit.site && onplace}
								<Button
									variant="outline"
									size="sm"
									aria-label={m.map_place_visit({ number: visit.number })}
									onclick={() => onplace(visit)}
								>
									<MapPinPlusIcon data-icon="inline-start" />
									{m.map_place()}
								</Button>
							{:else if !visit.site}
								<span class="text-muted-foreground">{m.map_no_site()}</span>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>
