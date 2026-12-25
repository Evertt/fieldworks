<!--
	@component
	The maintenance module's card on the dashboard (`dashboard.cards`, `#lib/dashboard/extensions.ts`):
	how many plans are overdue and due within 30 days, each linking to the due list with that range.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import StatTile from "#lib/components/stat-tile.svelte";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { getMaintenanceOverview } from "../../overview.remote.ts";

	const data = $derived(await getMaintenanceOverview());
	const list = resolve("/(app)/(modules)/maintenance");
</script>

<Card.Root data-maintenance-overview>
	<Card.Header>
		<Card.Title>{m.maintenance_title()}</Card.Title>
		<Card.Description>{m.maintenance_dashboard_description()}</Card.Description>
	</Card.Header>
	<!-- The two tiles side by side where the card is wide enough, else one above the other. -->
	<Card.Content class="@container">
		<div class="grid gap-4 @sm:grid-cols-2">
			<StatTile
				layout="card"
				label={m.maintenance_dashboard_overdue()}
				value={formatNumber(data.overdue)}
				href="{list}?due=overdue"
			/>
			<!-- The due list's default range: overdue plus the next 30 days. -->
			<StatTile
				layout="card"
				label={m.maintenance_dashboard_soon()}
				value={formatNumber(data.soon)}
				href={list}
			/>
		</div>
	</Card.Content>
</Card.Root>
