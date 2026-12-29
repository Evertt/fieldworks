<!--
	@component
	Warehouse & scanning (Figuur 4): the KPI tiles, the process (inbound, putaway, picking) with the
	pallets it works on and its guided scan steps, the stock per zone with the locations, and the
	live scan log, refused scans too.
-->
<script lang="ts">
	import BoxIcon from "@lucide/svelte/icons/box";
	import ClipboardListIcon from "@lucide/svelte/icons/clipboard-list";
	import PackageCheckIcon from "@lucide/svelte/icons/package-check";
	import WarehouseIcon from "@lucide/svelte/icons/warehouse";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import FilterChips from "#lib/components/filter-chips.svelte";
	import StatTile from "#lib/components/stat-tile.svelte";
	import { formatNumber, formatPercent, formatTime } from "#lib/i18n/format.ts";
	import { palletStatusDisplay, scanOutcomeDisplay } from "#modules/transport/display.ts";
	import { transportLabels } from "#modules/transport/labels.ts";
	import { docks, type WarehouseStep, warehouseSteps } from "#modules/transport/model.ts";
	import { getWarehouse } from "#modules/transport/transport.remote.ts";
	import TransportHeader from "#modules/transport/ui/transport-header.svelte";

	import ScanSteps from "./scan-steps.svelte";

	const warehouse = $derived(await getWarehouse());
	refreshOnActivity(() => getWarehouse().refresh(), { types: ["transport_pallet"] });

	let step = $state<WarehouseStep>("inbound");
	let dock = $state<string>(docks[2]);
	let barcode = $state("");
	let search = $state("");

	const worklist = $derived(
		step === "inbound"
			? warehouse.announced
			: step === "putaway"
				? warehouse.received
				: warehouse.picking,
	);
	const stock = $derived.by(() => {
		const term = search.trim().toLowerCase();
		const rows = term
			? warehouse.stock.filter(
					(row) =>
						row.barcode.includes(term) ||
						row.customer.toLowerCase().includes(term) ||
						(row.location ?? "").toLowerCase().includes(term),
				)
			: warehouse.stock;
		return rows.slice(0, 40);
	});
</script>

<div class="flex flex-col gap-6">
	<TransportHeader
		current="warehouse"
		title={m.transport_warehouse_title()}
		description={m.transport_warehouse_description()}
	/>

	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<StatTile
			layout="card"
			icon={BoxIcon}
			label={m.transport_kpi_to_receive()}
			value={formatNumber(warehouse.figures.announced)}
			detail={m.transport_kpi_to_receive_detail()}
		/>
		<StatTile
			layout="card"
			icon={PackageCheckIcon}
			tone="warning"
			label={m.transport_kpi_putaway()}
			value={formatNumber(warehouse.figures.received)}
			detail={m.transport_kpi_putaway_detail()}
		/>
		<StatTile
			layout="card"
			icon={ClipboardListIcon}
			tone="info"
			label={m.transport_kpi_picking()}
			value={formatNumber(warehouse.figures.picking)}
			detail={m.transport_kpi_picking_detail()}
		/>
		<StatTile
			layout="card"
			icon={WarehouseIcon}
			tone="success"
			label={m.transport_kpi_free()}
			value={formatNumber(warehouse.figures.free)}
			detail={m.transport_kpi_free_detail({
				taken: String(warehouse.figures.locations - warehouse.figures.free),
				total: String(warehouse.figures.locations),
			})}
		/>
	</div>

	<Card.Root>
		<Card.Header>
			<FilterChips
				label={m.transport_warehouse_process()}
				options={warehouseSteps.map((value) => ({
					value,
					label: transportLabels.label("warehouseStep", value),
				}))}
				value={step}
				onchange={(value) => {
					if (value) step = value as WarehouseStep;
					barcode = "";
				}}
			/>
			<Card.Action class="flex items-center gap-2">
				<Label for="dock" class="text-xs text-muted-foreground">{m.transport_field_dock()}</Label>
				<NativeSelect.Root id="dock" size="sm" bind:value={dock}>
					{#each docks as each (each)}
						<option value={each}>{each}</option>
					{/each}
				</NativeSelect.Root>
			</Card.Action>
		</Card.Header>
		<Card.Content class="grid gap-6 md:grid-cols-[18rem_minmax(0,1fr)]">
			<div class="flex flex-col gap-2">
				<span class="text-sm font-medium">
					{step === "inbound"
						? m.transport_warehouse_announced({ count: String(worklist.length) })
						: step === "putaway"
							? m.transport_warehouse_received({ count: String(worklist.length) })
							: m.transport_warehouse_to_pick({ count: String(worklist.length) })}
				</span>
				{#each worklist as pallet (pallet.id)}
					<button
						type="button"
						class="flex flex-col gap-1 rounded-md border p-3 text-left text-sm hover:bg-muted/50 {barcode ===
						pallet.barcode
							? 'border-primary'
							: ''}"
						onclick={() => (barcode = pallet.barcode)}
						data-worklist-pallet={pallet.barcode}
					>
						<span class="font-mono text-xs font-medium">{pallet.barcode}</span>
						<span class="font-medium">{pallet.customer}</span>
						<span class="text-xs text-muted-foreground">
							{transportLabels.label("palletCondition", pallet.condition)} ·
							{m.transport_weight_colli({
								kg: String(pallet.weightKg),
								colli: String(pallet.colli),
							})}
							{#if pallet.location}· {pallet.location}{/if}
							{#if pallet.dock}· {pallet.dock}{/if}
						</span>
						<EnumBadge display={palletStatusDisplay} value={pallet.status} />
					</button>
				{:else}
					<p class="text-sm text-muted-foreground">{m.transport_warehouse_nothing()}</p>
				{/each}
			</div>
			{#key step}
				<ScanSteps {step} bind:dock bind:barcode />
			{/key}
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>{m.transport_warehouse_stock()}</Card.Title>
		</Card.Header>
		<Card.Content class="flex flex-col gap-4">
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-zones>
				{#each warehouse.zones as zone (zone.zone)}
					{const share = $derived(zone.total ? zone.taken / zone.total : 0)}
					<div class="flex flex-col gap-1.5">
						<div class="flex justify-between text-sm">
							<span class="font-medium">{m.transport_zone({ zone: zone.zone })}</span>
							<span class="text-muted-foreground tabular-nums"
								>{formatPercent(Math.round(share * 100), { basis: "percent" })}</span
							>
						</div>
						<div class="h-2 overflow-hidden rounded-full bg-muted">
							<div
								class="h-full rounded-full {share > 0.8 ? 'bg-warning' : 'bg-primary'}"
								style:width="{share * 100}%"
							></div>
						</div>
						<span class="text-xs text-muted-foreground">
							{m.transport_zone_taken({ taken: String(zone.taken), total: String(zone.total) })}
						</span>
					</div>
				{/each}
			</div>
			<Input
				bind:value={search}
				placeholder={m.transport_warehouse_search()}
				class="max-w-sm"
				aria-label={m.transport_warehouse_search()}
			/>
			<ul class="max-h-80 divide-y overflow-auto text-sm">
				{#each stock as row (row.id)}
					<li
						class="grid grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)_6rem] items-center gap-3 py-1.5"
					>
						<span class="font-mono">{row.location}</span>
						<span class="font-mono text-xs">{row.barcode}</span>
						<span class="truncate">{row.customer}</span>
						<EnumBadge display={palletStatusDisplay} value={row.status} />
					</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>

	<Card.Root data-scan-log>
		<Card.Header>
			<Card.Title>{m.transport_warehouse_scan_log()}</Card.Title>
		</Card.Header>
		<Card.Content>
			<ul class="divide-y text-sm">
				{#each warehouse.scans as entry (entry.id)}
					<li
						class="grid grid-cols-[4rem_8rem_minmax(0,1fr)_6rem_minmax(0,1.5fr)_6rem] items-center gap-3 py-1.5"
					>
						<span class="text-muted-foreground tabular-nums">{formatTime(entry.at)}</span>
						<span class="truncate">{entry.userName}</span>
						<span class="font-mono text-xs">{entry.barcode}</span>
						<span class="text-muted-foreground">{entry.from ?? "—"}</span>
						<span class="truncate">{entry.message ?? entry.to ?? "—"}</span>
						<EnumBadge display={scanOutcomeDisplay} value={entry.outcome} />
					</li>
				{:else}
					<li class="py-2 text-muted-foreground">{m.transport_warehouse_no_scans()}</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
</div>
