<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import MapIcon from "@lucide/svelte/icons/map";
	import { toast } from "svelte-sonner";

	import Callout from "#lib/components/callout.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import ToolbarBand, { bandButton } from "#lib/components/toolbar-band.svelte";
	import { currentDay, isDay } from "#lib/dates.ts";
	import { Clock } from "#lib/hooks/clock.svelte.ts";
	import { refreshOnChange } from "#lib/hooks/refresh-on-change.svelte.ts";
	import { formatLongDay, formatTimeAgo } from "#lib/i18n/index.ts";
	import { orderStatusDisplay } from "#lib/orders/index.ts";
	import { getMap, placeSite, watchMap } from "#modules/map/map.remote.ts";
	import VisitList from "#modules/map/map/visit-list.svelte";
	import VisitMap from "#modules/map/map/visit-map.svelte";
	import { isPlaced, pinsOf, type Place } from "#modules/map/place.ts";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(app)/(modules)/map"> } = $props();

	const today = currentDay();
	const asked = $derived(page.url.searchParams.get("day"));
	const day = $derived(isDay(asked) ? Temporal.PlainDate.from(asked) : today);
	const data = $derived(await getMap(day.toString()));
	refreshOnChange(
		watchMap,
		() => getMap(day.toString()).refresh(),
		() => data.readAt,
	);

	const href = (to: Temporal.PlainDate) =>
		resolve("/(app)/(modules)/map") + (to.equals(today) ? "" : `?day=${to}`);

	type Visit = (typeof data)["visits"][number];
	const grouped = $derived(pinsOf(data.visits));
	const pins = $derived(
		grouped.map(({ key, place, jobs }) => ({
			key,
			place,
			count: jobs.length,
			label: jobs
				.map((job) => [job.customer.name, job.number, job.crew[0]?.name].filter(Boolean).join(", "))
				.join("; "),
			// Of the first that isn't done yet: what's still to come there.
			tone: orderStatusDisplay[(jobs.find((job) => job.status !== "completed") ?? jobs[0]).status]
				.tone,
		})),
	);
	const clock = new Clock(60_000);
	const people = $derived(
		data.engineers.map(({ place, ...one }) => ({
			key: `engineer:${one.id}`,
			place,
			name: one.name,
			label: m.map_engineer_seen({ name: one.name, when: formatTimeAgo(one.at, clock.now) }),
		})),
	);

	let selected = $state<string | null>(null);
	const person = $derived(people.find((one) => one.key === selected));
	const pinOf = (visit: Visit) => grouped.find((pin) => pin.jobs.includes(visit))?.key;
	const missing = $derived(data.visits.filter((visit) => !isPlaced(visit.site)).length);

	/** The site being put on the map, as it was when that started. */
	let placing = $state.raw<NonNullable<Visit["site"]>>();
	let aimed = $state.raw<Place>();
	let saving = $state(false);
	const aim = $derived(placing && { near: isPlaced(placing) ? placing : placing.near });

	let stage = $state<HTMLElement>();
	const show = () => stage?.scrollIntoView({ block: "nearest" });

	async function place() {
		if (!placing || !aimed) return;
		const { id, version, name } = placing;
		saving = true;
		const saved = await ran(async () => {
			await placeSite({ id, version, ...aimed! });
			await getMap(day.toString()).refresh();
		}, m.map_place_failed());
		saving = false;
		if (!saved) return;
		placing = undefined;
		toast.success(m.map_placed({ name }));
	}
</script>

<svelte:head>
	<title>{m.map_title()}</title>
</svelte:head>

<ToolbarBand
	title={m.map_title()}
	icon={MapIcon}
	count={m.common_count_orders({ count: data.visits.length })}
	description={formatLongDay(day)}
>
	{#snippet actions()}
		<div class="flex items-center gap-2">
			<Button
				href={href(day.subtract({ days: 1 }))}
				variant="ghost"
				size="icon"
				class={bandButton}
				aria-label={m.map_previous_day()}
			>
				<ChevronLeftIcon />
			</Button>
			<Button
				href={href(day.add({ days: 1 }))}
				variant="ghost"
				size="icon"
				class={bandButton}
				aria-label={m.map_next_day()}
			>
				<ChevronRightIcon />
			</Button>
			<Button href={href(today)} variant="ghost" class={bandButton} disabled={day.equals(today)}>
				{m.map_today()}
			</Button>
		</div>
	{/snippet}
</ToolbarBand>

<div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
	<div class="flex flex-col gap-3 lg:sticky lg:top-4 lg:self-start" bind:this={stage}>
		{#if placing}
			<div
				class="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3 text-sm"
				role="group"
				aria-label={m.map_placing({ name: placing.name })}
			>
				<div>
					<p class="font-medium">{m.map_placing({ name: placing.name })}</p>
					<p class="text-muted-foreground">{m.map_placing_hint()}</p>
				</div>
				<div class="flex gap-2">
					<Button variant="outline" onclick={() => (placing = undefined)}>
						{m.common_cancel()}
					</Button>
					<Button onclick={place} disabled={!aimed || saving}>{m.map_place_here()}</Button>
				</div>
			</div>
		{/if}
		<VisitMap
			class="h-[55svh] lg:h-[calc(100svh-15rem)]"
			{pins}
			{people}
			{selected}
			{aim}
			style={data.style}
			onselect={(key) => (selected = key === selected ? null : key)}
			onaim={(at) => (aimed = at)}
		/>
		{#if person}
			<p class="text-sm" role="status">{person.label}</p>
		{/if}
	</div>

	<div class="flex flex-col gap-4">
		{#if missing}
			<Callout>{m.map_missing({ count: missing })}</Callout>
		{/if}
		{#if data.visits.length}
			<VisitList
				visits={data.visits}
				{day}
				chosen={(visit) => selected !== null && pinOf(visit) === selected}
				onchoose={(visit) => {
					selected = pinOf(visit) ?? null;
					show();
				}}
				onplace={(visit) => {
					aimed = undefined;
					placing = visit.site ?? undefined;
					show();
				}}
			/>
		{:else}
			<Empty.Root class="border">
				<Empty.Header>
					<Empty.Media variant="icon"><MapIcon /></Empty.Media>
					<Empty.Title>{m.map_empty()}</Empty.Title>
					<Empty.Description>{m.map_empty_description()}</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{/if}
	</div>
</div>
