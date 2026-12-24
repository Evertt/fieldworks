<!--
	@component
	The orders of a year in numbers: per month, per type, and by customer and engineer. The year and
	the type are in the URL (`?year=`, `?type=`), so a link keeps them.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import FilterChips from "#lib/components/filter-chips.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { formatNumber, label } from "#lib/i18n/index.ts";
	import { orderTypes } from "#lib/models.ts";
	import { yearBounds } from "#lib/schema.ts";

	import { getOrderTypes } from "../type-settings/type-settings.remote.ts";
	import { offeredOrderTypes } from "../types.ts";
	import CountTable from "./count-table.svelte";
	import MonthsChart from "./months-chart.svelte";
	import { getOrderStatistics } from "./statistics.remote.ts";

	const thisYear = currentDay().year;
	const year = $derived.by(() => {
		const asked = Number(page.url.searchParams.get("year") ?? thisYear);
		const known = Number.isInteger(asked) && asked >= yearBounds.min && asked <= thisYear;
		return known ? asked : thisYear;
	});
	const type = $derived(
		orderTypes.find((each) => each === page.url.searchParams.get("type")) ?? null,
	);
	const [data, settings] = $derived(
		await Promise.all([getOrderStatistics({ year, type }), getOrderTypes()]),
	);

	const here = resolve("/(app)/orders/statistics");
	const to = (change: { year?: number; type?: string | null }) => {
		const next = { year, type, ...change };
		return `${here}?year=${next.year}${next.type ? `&type=${next.type}` : ""}`;
	};
	refreshOnActivity(() => getOrderStatistics({ year, type }).refresh(), {
		types: ["order", "customer", "engineer"],
		delay: 2500,
	});
</script>

<PageHeader
	title={m.orders_statistics()}
	description={m.orders_statistics_description()}
	breadcrumbs={[
		{ label: m.orders_title(), href: resolve("/(app)/orders") },
		{ label: m.orders_statistics() },
	]}
>
	{#snippet actions()}
		<Button
			href={year > yearBounds.min ? to({ year: year - 1 }) : undefined}
			disabled={year <= yearBounds.min}
			variant="outline"
			size="icon"
			aria-label={m.orders_statistics_year_before()}
			data-sveltekit-replacestate
		>
			<ChevronLeftIcon />
		</Button>
		<span class="px-2 text-lg font-semibold tabular-nums" data-year>{year}</span>
		<Button
			href={year < thisYear ? to({ year: year + 1 }) : undefined}
			disabled={year >= thisYear}
			variant="outline"
			size="icon"
			aria-label={m.orders_statistics_year_after()}
			data-sveltekit-replacestate
		>
			<ChevronRightIcon />
		</Button>
	{/snippet}
</PageHeader>

<FilterChips
	label={m.orders_field_type()}
	value={type}
	all={{ label: m.orders_statistics_all_types(), href: to({ type: null }) }}
	options={offeredOrderTypes(settings).map((each) => ({
		value: each,
		label: label("orderType", each),
		href: to({ type: each }),
	}))}
	data-sveltekit-replacestate
/>

{#if data.total}
	<MonthsChart months={data.months} />
	<CountTable
		title={m.orders_statistics_per_type()}
		description={m.orders_statistics_days_note()}
		columns={[
			m.orders_field_type(),
			m.orders_statistics_made(),
			m.orders_statistics_done(),
			m.orders_statistics_cancelled(),
			m.orders_statistics_hours(),
			m.orders_statistics_days(),
		]}
		rows={data.types.map((each) => [
			label("orderType", each.type),
			formatNumber(each.made),
			formatNumber(each.done),
			formatNumber(each.cancelled),
			formatNumber(each.hours),
			each.days === null ? "—" : formatNumber(each.days),
		])}
	/>
	<div class="grid items-start gap-6 lg:grid-cols-2">
		<CountTable
			title={m.orders_statistics_customers()}
			columns={[m.orders_customer(), m.orders_statistics_made(), m.orders_statistics_hours()]}
			rows={data.customers.map((each) => [
				each.name,
				formatNumber(each.made),
				formatNumber(each.hours),
			])}
		/>
		<CountTable
			title={m.orders_statistics_engineers()}
			columns={[m.orders_engineer(), m.orders_statistics_done(), m.orders_statistics_hours()]}
			rows={data.engineers.map((each) => [
				each.name,
				formatNumber(each.done),
				formatNumber(each.hours),
			])}
		/>
	</div>
{:else}
	<p class="text-muted-foreground">{m.orders_statistics_none()}</p>
{/if}
