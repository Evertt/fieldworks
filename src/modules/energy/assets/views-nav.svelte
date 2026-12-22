<!--
	@component
	A site's two views of its energy, as the mockup's switch: per zone (the building, its zones and
	doors) and per asset (the register, its meters and their control).
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import SegmentedNav from "#lib/components/segmented-nav.svelte";

	let { site, current }: { site: string; current: "zones" | "assets" } = $props();

	const items = $derived([
		{
			label: m.energy_assets_view_zones(),
			href: resolve("/(app)/(modules)/energy/[site]", { site }),
			current: current === "zones",
		},
		{
			label: m.energy_assets_view_assets(),
			href: resolve("/(app)/(modules)/energy/[site]/assets", { site }),
			current: current === "assets",
		},
	]);
</script>

<SegmentedNav label={m.energy_assets_views_label()} {items} data-energy-views />
