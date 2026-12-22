<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";
	import CircleAlertIcon from "@lucide/svelte/icons/circle-alert";
	import RadioIcon from "@lucide/svelte/icons/radio";
	import ThermometerIcon from "@lucide/svelte/icons/thermometer";
	import ZapIcon from "@lucide/svelte/icons/zap";

	import { canManage } from "#lib/auth/can-manage.ts";
	import SimulationBar from "#lib/components/simulation/simulation-bar.svelte";
	import { getSimulation } from "#lib/components/simulation/simulation.remote.ts";
	import { Clock } from "#lib/hooks/clock.svelte.ts";
	import { refreshOnChange } from "#lib/hooks/refresh-on-change.svelte.ts";
	import { formatNumber } from "#lib/i18n/index.ts";
	import { ASSET_SEED } from "#modules/energy/assets.ts";
	import AssetDetail from "#modules/energy/assets/asset-detail.svelte";
	import AssetList from "#modules/energy/assets/asset-list.svelte";
	import { getEnergyAssets } from "#modules/energy/assets/assets.remote.ts";
	import type { Asset } from "#modules/energy/assets/types.ts";
	import ViewsNav from "#modules/energy/assets/views-nav.svelte";
	import { formatAssetKw } from "#modules/energy/display.ts";
	import { getEnergySite, watchEnergy } from "#modules/energy/energy.remote.ts";
	import HeroBanner, { type HeroChip } from "#modules/energy/overview/hero-banner.svelte";
	import KpiTile from "#modules/energy/overview/kpi-tile.svelte";
	import { assetPowerKw } from "#modules/energy/simulation.ts";

	let { params }: { params: RouteParams<"/(app)/(modules)/energy/[site]/assets"> } = $props();

	const siteId = $derived(Number(params.site));
	const [site, assets, simulation, manager] = $derived(
		await Promise.all([
			getEnergySite(siteId),
			getEnergyAssets(siteId),
			getSimulation("energy"),
			canManage(),
		]),
	);

	// Live: a command (also another manager's) or a change in the setup shows.
	refreshOnChange(watchEnergy, () => getEnergyAssets(siteId).refresh());

	// The demo's readings every 2 seconds, while the simulation runs (always without one).
	const live = $derived(simulation ? simulation.running : true);
	const clock = new Clock(2_000);
	const now = $derived(live ? clock.now : Temporal.Now.instant());

	const powerOf = (asset: Asset) =>
		assetPowerKw(asset, now, { timeZone: site.timeZone, seed: ASSET_SEED });

	const asked = $derived(Number(page.url.searchParams.get("asset")));
	const selected = $derived(assets.find((asset) => asset.id === asked) ?? assets[0]);
	const pageHref = $derived(
		resolve("/(app)/(modules)/energy/[site]/assets", { site: params.site }),
	);
	const hrefOf = (asset: Asset) => `${pageHref}?asset=${asset.id}`;

	const totalOf = (medium: Asset["medium"]) =>
		assets
			.filter((asset) => asset.medium === medium)
			.reduce((sum, asset) => sum + (powerOf(asset) ?? 0), 0);
	const online = $derived(assets.filter((asset) => asset.online).length);
	const controllable = $derived(assets.filter((asset) => asset.control !== "none").length);

	const chips = $derived<HeroChip[]>([
		{ label: m.energy_hero_module(), id: "module" },
		{ label: m.energy_assets_demo(), dot: live ? "live" : "still", plain: true, id: "state" },
		{ label: site.name, id: "site" },
	]);
</script>

<div class="flex flex-col gap-4" data-energy-assets>
	<HeroBanner
		title={m.energy_assets_title()}
		description={m.energy_assets_description()}
		{chips}
		breadcrumbs={[
			{ label: m.energy_title(), href: resolve("/(app)/(modules)/energy") },
			{
				label: site.name,
				href: resolve("/(app)/(modules)/energy/[site]", { site: params.site }),
			},
			{ label: m.energy_assets_view_assets() },
		]}
	/>

	<div class="flex flex-wrap items-center gap-2">
		<ViewsNav site={params.site} current="assets" />
	</div>

	<SimulationBar module="energy" label={m.energy_simulation_title()} />

	<div class="grid grid-cols-2 gap-3 xl:grid-cols-4">
		<KpiTile
			kpi="electric"
			icon={ZapIcon}
			tone="text-primary"
			label={m.energy_assets_kpi_electric()}
			value={formatAssetKw(totalOf("electricity"), "electricity")}
		/>
		<KpiTile
			kpi="heat"
			icon={ThermometerIcon}
			tone="text-warning"
			label={m.energy_assets_kpi_heat()}
			value={formatAssetKw(totalOf("heat"), "heat")}
		/>
		<KpiTile
			kpi="meters"
			icon={RadioIcon}
			tone={online < assets.length ? "text-destructive" : "text-success"}
			label={m.energy_assets_kpi_meters()}
			value={m.energy_assets_kpi_meters_value({
				online: formatNumber(online),
				total: formatNumber(assets.length),
			})}
		/>
		<KpiTile
			kpi="controllable"
			icon={CircleAlertIcon}
			tone="text-info"
			label={m.energy_assets_kpi_controllable()}
			value={formatNumber(controllable)}
			detail={m.energy_assets_kpi_monitored({
				monitored: formatNumber(assets.length - controllable),
			})}
		/>
	</div>

	{#if selected}
		<div class="grid items-start gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
			<aside class="min-w-0 xl:sticky xl:top-20">
				<AssetList {assets} selected={selected.id} {hrefOf} {powerOf} />
			</aside>
			<AssetDetail
				site={siteId}
				asset={selected}
				power={powerOf(selected)}
				{now}
				timeZone={site.timeZone}
				{live}
				{manager}
			/>
		</div>
	{:else}
		<p class="py-8 text-center text-sm text-muted-foreground">{m.energy_assets_none()}</p>
	{/if}
</div>
