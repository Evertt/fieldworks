<!--
	@component
	Dossiers (Figuur 5): a dossier per trip of today (own fleet or charter, its carrier, the CO2
	estimate from its fuel), and the week's revenue and margin per department: own transport,
	charter and the warehouse's storage. CO2 is an estimate (3.24 kg CO2e per litre of diesel,
	GLEC/ISO 14083). Exact Online isn't connected.
-->
<script lang="ts">
	import EuroIcon from "@lucide/svelte/icons/euro";
	import FolderIcon from "@lucide/svelte/icons/folder";
	import LeafIcon from "@lucide/svelte/icons/leaf";
	import TruckIcon from "@lucide/svelte/icons/truck";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import StatTile from "#lib/components/stat-tile.svelte";
	import { formatCents, formatNumber } from "#lib/i18n/format.ts";
	import { executionDisplay } from "#modules/transport/display.ts";
	import { STORAGE_CENTS_PER_PALLET_DAY } from "#modules/transport/model.ts";
	import { getDossiers } from "#modules/transport/transport.remote.ts";
	import TransportHeader from "#modules/transport/ui/transport-header.svelte";

	const dossiers = $derived(await getDossiers());
	let selected = $state<number | null>(null);
	const trip = $derived(dossiers.trips.find((each) => each.id === selected) ?? dossiers.trips[0]);
	const tonnes = (grams: number) => formatNumber(Math.round(grams / 100_000) / 10);
	const kg = (grams: number) => formatNumber(Math.round(grams / 1000));
</script>

<div class="flex flex-col gap-6">
	<TransportHeader
		current="dossiers"
		title={m.transport_dossiers_title()}
		description={m.transport_dossiers_description()}
	/>

	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<StatTile
			layout="card"
			icon={FolderIcon}
			label={m.transport_kpi_dossiers()}
			value={formatNumber(dossiers.figures.dossiers)}
		/>
		<StatTile
			layout="card"
			icon={TruckIcon}
			tone="warning"
			label={m.transport_kpi_charters()}
			value={formatNumber(dossiers.figures.charters)}
		/>
		<StatTile
			layout="card"
			icon={LeafIcon}
			tone="success"
			label={m.transport_kpi_co2()}
			value={m.transport_tonnes({ value: tonnes(dossiers.figures.co2Grams) })}
			detail={m.transport_kpi_co2_detail()}
		/>
		<StatTile
			layout="card"
			icon={EuroIcon}
			tone="brand"
			label={m.transport_kpi_warehouse_revenue()}
			value={formatCents(dossiers.figures.storedPallets * STORAGE_CENTS_PER_PALLET_DAY)}
			detail={m.transport_kpi_warehouse_revenue_detail()}
		/>
	</div>

	<div class="grid gap-4 lg:grid-cols-2">
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.transport_dossiers_list()}</Card.Title>
			</Card.Header>
			<Card.Content class="flex flex-col gap-2">
				{#each dossiers.trips as each (each.id)}
					<button
						type="button"
						class="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm hover:bg-muted/50 {trip?.id ===
						each.id
							? 'border-primary'
							: ''}"
						onclick={() => (selected = each.id)}
					>
						<span><span class="font-mono">{each.number}</span> · {each.customer}</span>
						<EnumBadge display={executionDisplay} value={each.execution} />
					</button>
				{/each}
			</Card.Content>
		</Card.Root>
		{#if trip}
			<Card.Root>
				<Card.Header>
					<Card.Title
						>{m.transport_dossier_of({ trip: trip.number, customer: trip.customer })}</Card.Title
					>
					<Card.Action>
						<span class="text-sm text-muted-foreground"
							>{m.transport_kg_co2({ value: kg(trip.co2Grams) })}</span
						>
					</Card.Action>
				</Card.Header>
				<Card.Content class="flex flex-col gap-3 text-sm">
					<p>
						{trip.execution === "charter"
							? m.transport_dossier_charter({ carrier: trip.carrier ?? "—" })
							: m.transport_dossier_own({ vehicle: trip.vehicle ?? "—" })}
					</p>
					<p class="text-muted-foreground">
						{m.transport_dossier_figures({
							km: formatNumber(trip.loadedKm),
							litres: formatNumber(trip.fuelLitres),
							revenue: formatCents(trip.revenueCents),
							cost: formatCents(trip.costCents),
						})}
					</p>
					<p class="text-xs text-muted-foreground">{m.transport_dossier_documents_later()}</p>
				</Card.Content>
			</Card.Root>
		{/if}
	</div>

	<Card.Root>
		<Card.Header>
			<Card.Title>{m.transport_week_revenue()}</Card.Title>
		</Card.Header>
		<Card.Content class="grid gap-4 sm:grid-cols-3">
			{#each [["own", m.transport_department_own], ["charter", m.transport_department_charter], ["warehouse", m.transport_department_warehouse]] as const as [key, label] (key)}
				<div class="flex flex-col gap-1 rounded-md border p-3">
					<span class="text-xs text-muted-foreground">{label()}</span>
					<span class="text-xl font-semibold"
						>{formatCents(dossiers.departments[key].revenueCents)}</span
					>
					<span class="text-xs text-muted-foreground">
						{m.transport_margin({ value: formatCents(dossiers.departments[key].marginCents) })}
					</span>
				</div>
			{/each}
			<p class="text-xs text-muted-foreground sm:col-span-3">{m.transport_dossiers_footnote()}</p>
		</Card.Content>
	</Card.Root>
</div>
