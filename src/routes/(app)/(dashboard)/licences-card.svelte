<!--
	@component
	A white-label tenant's licences on the dashboard (Salvo Connect's, with its licence model in
	`../tenant-brands.ts`): its connected assets and customer locations, the recurring revenue to the
	platform (a month and a year), and what its customers pay at the advised prices with the
	tenant's gross margin. Nothing for a tenant without a licence model.
-->
<script lang="ts">
	import { getCurrentTenant } from "#lib/auth/session.remote.ts";
	import StatTile from "#lib/components/stat-tile.svelte";
	import { formatCents, formatNumber, formatPercent, formatWholeEuros } from "#lib/i18n/index.ts";

	import { licenceRevenue, tenantBrand } from "../tenant-brands.ts";
	import { getConnectedAssets } from "./dashboard.remote.ts";

	const tenant = $derived(await getCurrentTenant());
	const model = $derived(tenantBrand(tenant.slug)?.licences);
	const counts = $derived(model ? await getConnectedAssets() : null);
	const revenue = $derived(model && counts ? licenceRevenue(model, counts) : null);
</script>

{#if model && counts && revenue}
	<Card.Root data-licences>
		<Card.Header>
			<Card.Title>{m.dashboard_licences_title({ name: tenant.name })}</Card.Title>
			<Card.Description>
				{m.dashboard_licences_description({ platform: model.platform })}
			</Card.Description>
		</Card.Header>
		<Card.Content class="@container">
			<div class="grid grid-cols-1 gap-4 @xs:grid-cols-2">
				<StatTile
					layout="figure"
					label={m.dashboard_licences_assets()}
					value={formatNumber(counts.assets)}
					detail={m.dashboard_licences_assets_detail()}
				/>
				<StatTile
					layout="figure"
					label={m.dashboard_licences_locations()}
					value={formatNumber(counts.locations)}
					detail={m.dashboard_licences_locations_detail()}
				/>
				<StatTile
					layout="figure"
					size="large"
					tone="brand"
					label={m.dashboard_licences_mrr({ platform: model.platform })}
					value={formatCents(revenue.mrr)}
					detail={m.dashboard_licences_per_month()}
				/>
				<StatTile
					layout="figure"
					size="large"
					tone="brand"
					label={m.dashboard_licences_arr()}
					value={formatWholeEuros(revenue.arr)}
					detail={m.dashboard_licences_arr_detail()}
				/>
				<StatTile
					layout="figure"
					label={m.dashboard_licences_customers()}
					value={formatCents(revenue.customers)}
					detail={m.dashboard_licences_customers_detail()}
				/>
				<StatTile
					layout="figure"
					tone={revenue.margin >= 0 ? "success" : "danger"}
					label={m.dashboard_licences_margin()}
					value={formatCents(revenue.margin)}
					detail={m.dashboard_licences_margin_detail({
						share: formatPercent(revenue.marginShare, { basis: "basisPoints" }),
					})}
				/>
			</div>
		</Card.Content>
		<Card.Footer class="text-sm text-muted-foreground">
			{m.dashboard_licences_terms({
				partner: formatCents(model.partner),
				location: formatCents(model.perLocation),
				asset: formatCents(model.perAsset),
				advisedLocation: formatCents(model.advisedPerLocation),
				advisedAsset: formatCents(model.advisedPerAsset),
			})}
		</Card.Footer>
	</Card.Root>
{/if}
