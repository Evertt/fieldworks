<!--
	@component
	An asset's panel, as the mockup's "Assetdetails": its name and place, whether its meter reads live,
	its live power and consumption against the period before, its consumption profile over 24 hours
	or 7 days (from the simulation, `assetSeries()`), its meter and connection, its safe demo control
	and its log (the commands sent to it: who, what, from and to).
-->
<script lang="ts">
	import GaugeIcon from "@lucide/svelte/icons/gauge";
	import RadioIcon from "@lucide/svelte/icons/radio";

	import ActivityCard from "#lib/components/activity/activity-card.svelte";
	import FilterChips from "#lib/components/filter-chips.svelte";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { ASSET_SEED } from "../assets.ts";
	import { changeClass, formatAssetKw, formatChange, formatKwh } from "../display.ts";
	import { energyLabels } from "../labels.ts";
	import { changePercent } from "../model.ts";
	import { assetSeries } from "../simulation.ts";
	import AssetControl from "./asset-control.svelte";
	import { assetIcons } from "./asset-icon.ts";
	import type { Asset } from "./types.ts";

	let {
		site,
		asset,
		power,
		now,
		timeZone,
		live,
		manager,
	}: {
		site: number;
		asset: Asset;
		/** Its live power in kW, null while its meter is offline. */
		power: number | null;
		now: Temporal.Instant;
		timeZone: string;
		/** Whether the readings run (the simulation isn't paused). */
		live: boolean;
		manager: boolean;
	} = $props();

	let range = $state<"day" | "week">("day");

	const Icon = $derived(assetIcons[asset.category]);
	// The profile once a minute: it needn't follow every 2-second tick.
	const minute = $derived(Math.floor(now.epochMilliseconds / 60_000));
	const series = $derived(
		assetSeries(asset, Temporal.Instant.fromEpochMilliseconds(minute * 60_000), {
			timeZone,
			seed: ASSET_SEED,
			range,
		}),
	);
	const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
	const current = $derived(total(series.current));
	// The period before to the same moment: today's hours so far against the same hours yesterday.
	const hoursSoFar = $derived(series.current.findLastIndex((value) => value > 0) + 1);
	const previous = $derived(
		total(range === "day" ? series.previous.slice(0, hoursSoFar) : series.previous),
	);
	const change = $derived(asset.online ? changePercent(current, previous) : null);
	const thermal = $derived(asset.medium === "heat");

	const ranges = $derived([
		{ value: "day", label: m.energy_assets_range_day() },
		{ value: "week", label: m.energy_assets_range_week() },
	]);
</script>

<section class="flex min-w-0 flex-col gap-4" aria-label={asset.name} data-asset-detail>
	<header class="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
		<div class="flex gap-3">
			<Icon class="mt-1 size-7 shrink-0 text-primary" aria-hidden="true" />
			<div>
				<h2 class="text-xl font-semibold">{asset.name}</h2>
				<p class="mt-1 text-xs text-muted-foreground">
					{[asset.code, asset.floor, asset.zoneName, asset.location].filter(Boolean).join(" · ")}
				</p>
			</div>
		</div>
		<span
			class="flex items-center gap-1 text-xs {asset.online ? 'text-success' : 'text-destructive'}"
		>
			<RadioIcon class="size-3" aria-hidden="true" />
			{asset.online
				? live
					? m.energy_assets_live()
					: m.energy_assets_paused()
				: m.energy_assets_last_reading()}
		</span>
	</header>

	<div class="grid grid-cols-2 gap-4 sm:grid-cols-4" data-asset-figures>
		<div>
			<p class="text-xs text-muted-foreground">
				{thermal ? m.energy_assets_heat_power() : m.energy_assets_power()}
			</p>
			<p class="mt-1 text-lg font-semibold tabular-nums" data-asset-live>
				{power === null ? "—" : formatAssetKw(power, asset.medium)}
			</p>
		</div>
		<div>
			<p class="text-xs text-muted-foreground">
				{range === "day" ? m.energy_assets_today() : m.energy_assets_week()}
			</p>
			<p class="mt-1 text-lg font-semibold tabular-nums">{formatKwh(current)}</p>
		</div>
		<div>
			<p class="text-xs text-muted-foreground">{m.energy_assets_previous()}</p>
			<p class="mt-1 text-lg font-semibold tabular-nums {changeClass(change)}">
				{formatChange(change)}
			</p>
			<p class="text-xs text-muted-foreground">{formatKwh(previous)}</p>
		</div>
		<div>
			<p class="text-xs text-muted-foreground">{m.energy_assets_rated()}</p>
			<p class="mt-1 text-lg font-semibold tabular-nums">
				{formatAssetKw(asset.ratedKw, asset.medium)}
			</p>
		</div>
	</div>

	<Card.Root data-asset-chart>
		<Card.Header>
			<Card.Title>{m.energy_assets_chart_title({ name: asset.name })}</Card.Title>
			<Card.Description>{m.energy_assets_chart_description()}</Card.Description>
			<Card.Action>
				<FilterChips
					label={m.energy_assets_range_label()}
					options={ranges}
					value={range}
					onchange={(value) => (range = value === "week" ? "week" : "day")}
				/>
			</Card.Action>
		</Card.Header>
		<Card.Content>
			{@render chart()}
		</Card.Content>
	</Card.Root>

	<div class="grid gap-4 md:grid-cols-2">
		<Card.Root data-asset-meter>
			<Card.Header>
				<Card.Title class="flex items-center gap-2 text-sm">
					<GaugeIcon class="size-4 text-primary" aria-hidden="true" />
					{m.energy_assets_meter_title()}
				</Card.Title>
			</Card.Header>
			<Card.Content>
				<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
					<dt class="text-muted-foreground">{m.energy_assets_meter_id()}</dt>
					<dd class="font-medium" data-meter-id>{asset.meterId ?? "—"}</dd>
					<dt class="text-muted-foreground">{m.energy_assets_protocol()}</dt>
					<dd class="font-medium">{asset.protocol ?? "—"}</dd>
					<dt class="text-muted-foreground">{m.energy_assets_medium()}</dt>
					<dd class="font-medium">{energyLabels.label("assetMedium", asset.medium)}</dd>
					<dt class="text-muted-foreground">{m.energy_assets_zone()}</dt>
					<dd class="font-medium">{asset.zoneCode} · {asset.zoneName}</dd>
					<dt class="text-muted-foreground">{m.energy_assets_location()}</dt>
					<dd class="font-medium">{asset.location ?? "—"}</dd>
					<dt class="text-muted-foreground">{m.energy_assets_connection()}</dt>
					<dd class="font-medium {asset.online ? 'text-success' : 'text-destructive'}">
						{asset.online ? m.energy_assets_meter_online() : m.energy_assets_meter_offline()}
					</dd>
					<dt class="text-muted-foreground">{m.energy_assets_control()}</dt>
					<dd class="font-medium">{energyLabels.label("assetControl", asset.control)}</dd>
					{#if asset.control === "setpoint"}
						<dt class="text-muted-foreground">{m.energy_assets_range()}</dt>
						<dd class="font-medium">
							{formatNumber(asset.setpointMin ?? 0)}–{formatNumber(asset.setpointMax ?? 0)}
							{asset.setpointUnit ?? ""}
						</dd>
					{/if}
				</dl>
			</Card.Content>
		</Card.Root>
		<Card.Root>
			<Card.Content>
				{#key asset.id}
					<AssetControl {site} {asset} {manager} />
				{/key}
			</Card.Content>
		</Card.Root>
	</div>

	<ActivityCard
		type="energy_consumer"
		id={asset.id}
		description={m.energy_assets_log_description()}
	/>
</section>

{#snippet chart()}
	{const max = $derived(Math.max(0.01, ...series.current, ...series.previous))}
	<div class="flex flex-col gap-2">
		<div class="flex gap-4 text-xs text-muted-foreground">
			<span class="flex items-center gap-1"
				><span class="size-2 bg-primary" aria-hidden="true"></span>{m.energy_assets_current()}</span
			>
			<span class="flex items-center gap-1"
				><span class="size-2 bg-muted-foreground/40" aria-hidden="true"
				></span>{m.energy_assets_previous()}</span
			>
		</div>
		<div class="flex h-40 items-end gap-1 border-b" aria-hidden="true">
			{#each series.current as value, index (index)}
				<div class="flex h-full flex-1 items-end gap-px">
					<div
						class="w-1/2 rounded-t-[2px] bg-muted-foreground/40"
						style:height="{(series.previous[index] / max) * 100}%"
					></div>
					<div class="w-1/2 rounded-t-[2px] bg-primary" style:height="{(value / max) * 100}%"></div>
				</div>
			{/each}
		</div>
		<div class="flex justify-between text-[0.625rem] text-muted-foreground" aria-hidden="true">
			{#if range === "day"}
				<span>00:00</span><span>12:00</span><span>23:00</span>
			{:else}
				<span>−6</span><span>−3</span><span>{m.energy_assets_today()}</span>
			{/if}
		</div>
		<table class="sr-only">
			<caption>{m.energy_assets_chart_title({ name: asset.name })}</caption>
			<thead>
				<tr>
					<th scope="col">{range === "day" ? m.energy_chart_hour() : m.energy_chart_day()}</th>
					<th scope="col">{m.energy_assets_current()}</th>
					<th scope="col">{m.energy_assets_previous()}</th>
				</tr>
			</thead>
			<tbody>
				{#each series.current as value, index (index)}
					<tr>
						<th scope="row"
							>{range === "day" ? `${String(index).padStart(2, "0")}:00` : index + 1}</th
						>
						<td>{formatKwh(value)}</td>
						<td>{formatKwh(series.previous[index])}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}
