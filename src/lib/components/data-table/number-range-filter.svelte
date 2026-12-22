<!--
	@component
	A filter on a number or an amount of money by ranges: each a minimum, a maximum or both, both
	included (`?quantity=..10`: at most 10; `5..`: at least 5; `5..10`; money in euros,
	`?total=500..`). Several are kept as one filter (the rows in any of them, `?quantity=2,5..8,12`),
	and a column that can be empty offers its rows without a value too (`none`). See `ranges.ts`.
	The column needs `filterFn: "inNumberRange"` or, for money (cents), `"inMoneyRange"` (a
	server-side list, `numberRange` or `moneyRange` in its definition). It goes inside the table's
	`Toolbar`, which lists it in its Filter menu and shows it as a pill while it's on; this component
	renders nothing of its own (see `RangeFilter`).
-->
<script lang="ts">
	import { formatCents, formatNumber } from "#lib/i18n/format.ts";

	import { filterColumn } from "./filters.svelte.ts";
	import RangeFilter from "./range-filter.svelte";
	import {
		euroCents,
		isRangeInput,
		moneyRangeToken,
		type NumberRange,
		numberRangeToken,
		parseMoneyRange,
		parseNumberRange,
	} from "./ranges.ts";
	import { useTableContext } from "./table.svelte.ts";
	import { noneToken } from "./url-state.ts";

	let {
		columnId,
		title: givenTitle,
		money: givenMoney,
		step: givenStep,
		min,
		none: givenNone,
	}: {
		columnId: string;
		/** The column's label if not given. */
		title?: string;
		/**
		 * An amount of money: cents in the table, euros in the inputs and the URL. The column's
		 * filter says (`moneyRange`) if not given.
		 */
		money?: boolean;
		/** The inputs' step, e.g. 1 for counts; cents for money, else any number. */
		step?: number | "any";
		/** The smallest value the inputs offer, e.g. 0 for counts. */
		min?: number;
		/**
		 * For a column that can be empty (`meta.filterNone`, the column's `meta.none` if not given): offers the rows without a value, with
		 * this label.
		 */
		none?: string | boolean;
	} = $props();

	const id = $props.id();
	const filter = filterColumn(useTableContext(), () => ({
		columnId,
		title: givenTitle,
		none: givenNone,
	}));
	const title = $derived(filter.title);
	const none = $derived(filter.none);

	const money = $derived(givenMoney ?? filter.column?.columnDef.meta?.filter === "moneyRange");
	const step = $derived(givenStep ?? (money ? 0.01 : "any"));

	const parse = (token: string) => (money ? parseMoneyRange(token) : parseNumberRange(token));
	const format = (value: number) => (money ? formatCents(value) : formatNumber(value));

	/** A range in words, e.g. `At most 10` or `5–10`. */
	function describe({ from, to }: NumberRange) {
		if (from !== null && to !== null) {
			return from === to
				? format(from)
				: m.common_table_range_between({ from: format(from), to: format(to) });
		}
		if (from !== null) return m.common_table_range_at_least({ value: format(from) });
		return m.common_table_range_at_most({ value: format(to ?? 0) });
	}

	function labelOf(token: string) {
		if (token === noneToken) return none ?? m.common_table_filter_none();
		const range = parse(token);
		return range ? describe(range) : token;
	}

	// The inputs (an empty number input binds `null`).
	let from = $state<number | null | undefined>(null);
	let to = $state<number | null | undefined>(null);

	/** An input's value as it's held: cents for money, from the digits it shows. */
	function valueOf(value: number | null | undefined) {
		if (value == null) return null;
		if (!isRangeInput(value)) return undefined;
		return money ? euroCents(value.toFixed(2)) : value;
	}

	/** The range being made, as the URL's token, if it is one; ends the wrong way round swapped. */
	const custom = $derived.by(() => {
		const low = valueOf(from);
		const high = valueOf(to);
		// Only an empty input opens an end. An invalid one cancels the whole range.
		if (low === undefined || high === undefined || (low === null && high === null))
			return undefined;
		const range =
			low !== null && high !== null && low > high
				? { from: high, to: low }
				: { from: low, to: high };
		const token = money ? moneyRangeToken(range) : numberRangeToken(range);
		return parse(token) ? token : undefined;
	});
</script>

{#snippet ends()}
	<Field.Field class="gap-1.5">
		<Field.Label for="{id}-from">{m.common_table_range_min()}</Field.Label>
		<Input id="{id}-from" type="number" inputmode="decimal" {step} {min} bind:value={from} />
	</Field.Field>
	<Field.Field class="gap-1.5">
		<Field.Label for="{id}-to">{m.common_table_range_max()}</Field.Label>
		<Input id="{id}-to" type="number" inputmode="decimal" {step} {min} bind:value={to} />
	</Field.Field>
{/snippet}

<RangeFilter
	{columnId}
	{title}
	{labelOf}
	{none}
	{ends}
	{custom}
	onadded={() => (from = to = null)}
/>
