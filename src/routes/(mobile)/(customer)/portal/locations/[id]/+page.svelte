<!--
	One of the customer's locations in the portal, read-only: where it is (under the app bar's title),
	"report a breakdown" of one of its units, and its units, each a row to its page.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import SirenIcon from "@lucide/svelte/icons/siren";

	import { LocationDocuments, UnitRow } from "#lib/equipment/components.ts";
	import AppBar from "#lib/shells/app-bar.svelte";

	import { getPortalLocation } from "../../customer.remote.ts";
	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const data = $derived(await getPortalLocation(params.id));
	const location = $derived(data.location);
</script>

<AppBar
	title={location.name}
	subtitle={[location.site.name, location.description].filter(Boolean).join(" · ")}
	back={{ href: resolve("/(mobile)/(customer)/portal/equipment"), label: m.client_tab_equipment() }}
/>

{#if data.units.length}
	<Button
		href={`${resolve("/(mobile)/(customer)/portal/report")}?location=${location.id}${page.url.searchParams.get("via") === "qr" ? "&via=qr" : ""}`}
		class="primary-action"
	>
		<SirenIcon data-icon="inline-start" />
		{m.client_report_here()}
	</Button>
	<div class="flex flex-col divide-y rounded-xl border bg-card px-4">
		{#each data.units as unit (unit.id)}
			<UnitRow
				{unit}
				href={resolve("/(mobile)/(customer)/portal/equipment/[serial]", {
					serial: unit.serialNumber,
				})}
				extras={{ category: unit.category }}
			/>
		{/each}
	</div>
{:else}
	<p class="px-1 text-[0.9375rem] text-muted-foreground">{m.client_location_no_units()}</p>
{/if}

<LocationDocuments locationId={data.location.id} />
