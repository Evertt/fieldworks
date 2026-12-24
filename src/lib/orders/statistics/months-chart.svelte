<!--
	@component
	The orders made in each month of a year: a stacked bar with a segment per status in the badges'
	colours, a legend, and the same numbers in a visually hidden table.
-->
<script lang="ts">
	import { BarChart } from "layerchart";

	import ChartTable from "#lib/components/charts/chart-table.svelte";
	import { settledWidth } from "#lib/components/charts/settled-width.ts";
	import type { ChartConfig } from "#lib/components/ui/chart/index.ts";
	import { formatMonth, formatNumber, formatShortMonth } from "#lib/i18n/index.ts";
	import { orderStatuses } from "#lib/models.ts";

	import { orderStatusDisplay } from "../display.ts";
	import type { OrdersInMonth } from "./statistics.ts";

	let { months }: { months: OrdersInMonth[] } = $props();

	// The chart's scale keys its bars by value: the months as text (their first days).
	const bars = $derived(months.map((each) => ({ ...each, month: each.month.toString() })));
	const first = (month: string) => Temporal.PlainDate.from(month);
	/** Whole numbers only on the count axis. */
	const countTick = (value: number) => (Number.isInteger(value) ? formatNumber(value) : "");

	const series = $derived(
		orderStatuses
			.filter((status) => months.some((month) => month[status]))
			.map((status) => ({
				key: status,
				label: orderStatusDisplay[status].label,
				color: orderStatusDisplay[status].color,
			})),
	);
	const config = $derived(
		Object.fromEntries(
			series.map(({ key, label, color }) => [key, { label, color }]),
		) satisfies ChartConfig,
	);
</script>

<Card.Root>
	<Card.Header><Card.Title>{m.orders_statistics_per_month()}</Card.Title></Card.Header>
	<Card.Content>
		<div class="flex flex-col gap-3" aria-hidden="true">
			<Chart.Container {config} class="aspect-auto h-72 w-full" {@attach settledWidth}>
				<BarChart
					data={bars}
					x="month"
					{series}
					seriesLayout="stack"
					stackPadding={2}
					props={{
						xAxis: {
							format: (month: string) => formatShortMonth(first(month)),
							tickOcclusion: { padding: 4 },
						},
						yAxis: { format: countTick },
					}}
				>
					{#snippet tooltip()}
						<Chart.Tooltip labelFormatter={(month: string) => formatMonth(first(month))} />
					{/snippet}
				</BarChart>
			</Chart.Container>
			<ul class="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
				{#each series as { key, label, color } (key)}
					<li class="flex items-center gap-1.5">
						<span class="size-2.5 shrink-0 rounded-[2px]" style:background-color={color}></span>
						{label}
					</li>
				{/each}
			</ul>
		</div>
		<ChartTable
			caption={m.orders_statistics_per_month()}
			columns={[m.orders_statistics_month(), ...series.map(({ label }) => label)]}
			rows={months.map((each) => [
				formatMonth(each.month),
				...series.map(({ key }) => formatNumber(each[key])),
			])}
		/>
	</Card.Content>
</Card.Root>
