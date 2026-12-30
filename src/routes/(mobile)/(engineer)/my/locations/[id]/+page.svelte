<!--
	A location in the engineer portal, where its QR code leads an engineer (`/q/<token>`): where it
	is, its units, and the engineer's open orders on them.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { LocationDocuments, UnitRow } from "#lib/equipment/components.ts";
	import AppBar from "#lib/shells/app-bar.svelte";

	import PlaceCard from "../../place-card.svelte";
	import { getMyLocation } from "../../places.remote.ts";
	import ScannedOrders from "../../scanned-orders.svelte";
	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const data = $derived(await getMyLocation(params.id));
</script>

<svelte:head>
	<title>{data.location.name} · {m.portal_title()}</title>
</svelte:head>

<AppBar
	title={data.location.name}
	back={{ href: resolve("/(mobile)/(engineer)/my"), label: m.common_back() }}
/>
{#if data.location.description}
	<p class="text-sm text-muted-foreground">{data.location.description}</p>
{/if}

<ScannedOrders orders={data.orders} />

<Card.Root>
	<Card.Header>
		<Card.Title>{m.portal_equipment()}</Card.Title>
		<Card.Description>{m.common_count_units({ count: data.units.length })}</Card.Description>
	</Card.Header>
	<Card.Content>
		<ul class="flex flex-col divide-y">
			{#each data.units as unit (unit.id)}
				<li>
					<UnitRow
						{unit}
						href={resolve("/(mobile)/(engineer)/my/equipment/[serial]", {
							serial: unit.serialNumber,
						})}
					/>
				</li>
			{:else}
				<li class="text-sm text-muted-foreground">{m.equipment_location_units_empty()}</li>
			{/each}
		</ul>
	</Card.Content>
</Card.Root>

<PlaceCard site={data.location.site} />

<LocationDocuments locationId={data.location.id} />
