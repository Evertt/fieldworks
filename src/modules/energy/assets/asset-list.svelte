<!--
	@component
	The register's list, as the mockup's "Per asset" column: a search (name, tag, meter, location or
	zone), chips per category with counts, and a card per asset with its location, whether its meter
	is online and its live power. Each card is a link that chooses it (`?asset=<id>`), so back and a
	reload keep the choice.
-->
<script lang="ts">
	import SearchIcon from "@lucide/svelte/icons/search";

	import FilterChips from "#lib/components/filter-chips.svelte";
	import { cn } from "#lib/utils.ts";

	import { formatAssetKw } from "../display.ts";
	import { energyLabels } from "../labels.ts";
	import { assetCategories } from "../model.ts";
	import { assetIcons } from "./asset-icon.ts";
	import type { Asset } from "./types.ts";

	let {
		assets,
		selected,
		hrefOf,
		powerOf,
	}: {
		assets: Asset[];
		selected: number | undefined;
		hrefOf: (asset: Asset) => string;
		/** The asset's live power in kW, or null while its meter is offline. */
		powerOf: (asset: Asset) => number | null;
	} = $props();

	let search = $state("");
	let category = $state<string | null>(null);

	const searched = $derived.by(() => {
		const term = search.trim().toLowerCase();
		if (!term) return assets;
		return assets.filter((asset) =>
			[asset.name, asset.code, asset.meterId, asset.location, asset.zoneName, asset.zoneCode]
				.filter(Boolean)
				.join(" ")
				.toLowerCase()
				.includes(term),
		);
	});
	const shown = $derived(
		category ? searched.filter((asset) => asset.category === category) : searched,
	);
	const chips = $derived(
		assetCategories
			.map((value) => ({
				value,
				label: energyLabels.label("assetCategory", value),
				count: searched.filter((asset) => asset.category === value).length,
			}))
			.filter((chip) => chip.count > 0),
	);
</script>

<div class="flex flex-col gap-3" data-asset-list>
	<label class="relative block">
		<span class="sr-only">{m.energy_assets_search()}</span>
		<SearchIcon
			class="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
			aria-hidden="true"
		/>
		<Input
			type="search"
			bind:value={search}
			placeholder={m.energy_assets_search()}
			class="pl-9"
			data-asset-search
		/>
	</label>
	<FilterChips
		label={m.energy_assets_category_label()}
		options={chips}
		value={category}
		all={{ label: m.energy_assets_all(), count: searched.length }}
		onchange={(value) => (category = value)}
		data-asset-categories
	/>
	<nav aria-label={m.energy_assets_list_label()} class="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
		{#each shown as asset (asset.id)}
			{const Icon = $derived(assetIcons[asset.category])}
			{const power = $derived(powerOf(asset))}
			<a
				href={hrefOf(asset)}
				aria-current={asset.id === selected ? "true" : undefined}
				data-sveltekit-replacestate
				data-sveltekit-noscroll
				data-asset={asset.code ?? asset.id}
				class={cn(
					"flex gap-3 rounded-lg border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
					asset.id === selected ? "border-primary bg-accent" : "bg-card hover:bg-muted",
				)}
			>
				<Icon class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
				<span class="flex min-w-0 flex-1 flex-col gap-1">
					<span class="text-sm font-semibold">{asset.name}</span>
					<span class="text-xs text-muted-foreground">
						{[asset.code, asset.zoneName, asset.location].filter(Boolean).join(" · ")}
					</span>
					<span class="flex items-center justify-between gap-2 text-xs">
						<span class={asset.online ? "text-success" : "text-destructive"}>
							{asset.online ? m.energy_assets_meter_online() : m.energy_assets_meter_offline()}
						</span>
						<span class="tabular-nums" data-asset-power>
							{power === null ? m.energy_assets_no_data() : formatAssetKw(power, asset.medium)}
						</span>
					</span>
				</span>
			</a>
		{:else}
			<p class="py-5 text-sm text-muted-foreground">{m.energy_assets_empty()}</p>
		{/each}
	</nav>
</div>
