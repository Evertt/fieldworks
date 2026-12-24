<!--
	@component
	Writes a purchase order, or changes a draft (`purchase`): the supplier, when it's expected, and the
	materials with what they cost. `start` fills a new one in, e.g. with what's running low at one
	supplier. What it chooses from loads when it opens (`purchase-fields.svelte`).
-->
<script lang="ts">
	import type { ComponentProps } from "svelte";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { lineItems } from "#lib/components/form/line-items.svelte.ts";
	import ErrorBoundary from "#lib/errors/error-boundary.svelte";

	import { lineRow, newLineRow, type StartingLine } from "./line-row.ts";
	import PurchaseFields from "./purchase-fields.svelte";
	import { type getPurchase, storePurchase } from "./purchasing.remote.ts";

	type Purchase = Awaited<ReturnType<typeof getPurchase>>;
	let {
		purchase,
		start,
		label,
		variant = "default",
		onsaved,
	}: {
		purchase?: Pick<Purchase, "order" | "lines">;
		start?: { key: string; supplierId: number | null; lines: StartingLine[] };
		/** The button that opens it. */
		label: string;
		variant?: ComponentProps<typeof Button>["variant"];
		/** Gets its number. */
		onsaved?: (number: string) => void;
	} = $props();

	const form = $derived(storePurchase.for(String(purchase?.order.id ?? start?.key ?? "new")));
	// As text, so the rows start over once the lines to start with changed, not with every refresh.
	const starting = $derived(JSON.stringify(purchase?.lines ?? start?.lines ?? []));
	const lines = $derived.by(() => {
		const from = JSON.parse(starting) as StartingLine[];
		return lineItems(() => (from.length ? from.map(lineRow) : [newLineRow()]));
	});
</script>

<FormDialog
	{form}
	title={purchase
		? m.purchasing_supplier_edit({ name: purchase.order.number })
		: m.purchasing_new()}
	hidden={{
		revision: purchase ? String(purchase.order.revision) : undefined,
		id: purchase ? String(purchase.order.id) : "",
	}}
	done={m.purchasing_saved()}
	ondone={(number) => {
		if (!purchase) lines.restart();
		if (number) onsaved?.(number);
	}}
	reset={!purchase}
	class="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
>
	{#snippet trigger(props)}<Button {...props} {variant}>{label}</Button>{/snippet}
	<ErrorBoundary name="purchase-choices">
		<PurchaseFields
			order={purchase?.order}
			supplierId={purchase?.order.supplierId ?? start?.supplierId}
			{form}
			{lines}
		/>
		{#snippet pending()}<Skeleton class="h-64" />{/snippet}
	</ErrorBoundary>
</FormDialog>
