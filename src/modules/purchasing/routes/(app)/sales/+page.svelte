<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import YearNav from "#lib/components/year-nav.svelte";
	import { askedYear } from "#lib/components/year-nav.ts";
	import { currentDay } from "#lib/dates.ts";
	import { formatCents } from "#lib/i18n/index.ts";
	import { formatQuantity } from "#modules/materials/api/quantity.ts";
	import { getMaterialSales } from "#modules/purchasing/purchasing.remote.ts";

	const _props: { params: RouteParams<"/(app)/(modules)/purchasing/sales"> } = $props();

	const thisYear = currentDay().year;
	const year = $derived(askedYear(page.url.searchParams));
	const sales = $derived(await getMaterialSales(year));
	const to = (other: number) => `${resolve("/(app)/(modules)/purchasing/sales")}?year=${other}`;
	refreshOnActivity(() => getMaterialSales(year).refresh(), {
		types: ["order", "material", "purchase_order"],
		delay: 2500,
	});
</script>

<PageHeader
	title={m.purchasing_sales()}
	description={m.purchasing_sales_description()}
	breadcrumbs={[
		{ label: m.purchasing_title(), href: resolve("/(app)/(modules)/purchasing") },
		{ label: m.purchasing_sales() },
	]}
>
	{#snippet actions()}
		<YearNav {year} max={thisYear} href={to} />
	{/snippet}
</PageHeader>

{#if sales.length}
	<Card.Root class="py-0">
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head>{m.purchasing_material()}</Table.Head>
					<Table.Head class="text-right">{m.purchasing_sales_used()}</Table.Head>
					<Table.Head class="text-right">{m.purchasing_sales_turnover()}</Table.Head>
					<Table.Head class="text-right">{m.purchasing_sales_margin()}</Table.Head>
					<Table.Head class="text-right">{m.purchasing_sales_stock()}</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each sales as each (each.id)}
					<Table.Row data-material={each.sku}>
						<Table.Cell>
							<a
								class="font-medium underline-offset-4 hover:underline"
								href={resolve("/(app)/(modules)/materials/[sku]", { sku: each.sku })}>{each.name}</a
							>
							<span class="block text-sm text-muted-foreground">{each.sku}</span>
						</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{formatQuantity(each.used, each.unit)}
						</Table.Cell>
						<Table.Cell class="text-right tabular-nums">{formatCents(each.turnover)}</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{each.margin === null ? "—" : formatCents(each.margin)}
						</Table.Cell>
						<Table.Cell class="text-right tabular-nums">
							{formatQuantity(each.stock, each.unit)}
						</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</Card.Root>
	{#if sales.some(({ margin }) => margin === null)}
		<p class="text-sm text-muted-foreground">{m.purchasing_sales_unknown()}</p>
	{/if}
{:else}
	<p class="text-muted-foreground">{m.purchasing_sales_none()}</p>
{/if}
