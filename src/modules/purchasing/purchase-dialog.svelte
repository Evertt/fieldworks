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
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import ErrorBoundary from "#lib/errors/error-boundary.svelte";

	import { lineRow, newLineRow, type StartingLine } from "./line-row.ts";
	import PurchaseFields from "./purchase-fields.svelte";
	import { type getPurchase, storePurchase } from "./purchasing.remote.ts";

	type Purchase = Awaited<ReturnType<typeof getPurchase>>;
	let {
		purchase: latest,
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

	const shown = new ShownRecord(() => ({
		purchase: latest,
		version: latest?.order.version,
		start,
	}));
	const purchase = $derived(shown.record.purchase);
	const form = $derived(storePurchase.for(shown.key));
	const lines = $derived.by(() => {
		const from = purchase?.lines ?? shown.record.start?.lines ?? [];
		return lineItems(() => (from.length ? from.map(lineRow) : [newLineRow()]));
	});
</script>

<FormDialog
	bind:open={shown.open}
	{form}
	title={purchase
		? m.purchasing_supplier_edit({ name: purchase.order.number })
		: m.purchasing_new()}
	hidden={{
		version: shown.version,
		id: purchase ? String(purchase.order.id) : "",
	}}
	done={m.purchasing_saved()}
	ondone={(number) => {
		if (!purchase) lines.restart();
		if (number) onsaved?.(number);
	}}
	reset={!purchase}
	class="sm:max-w-xl"
>
	{#snippet trigger(props)}<Button {...props} {variant}>{label}</Button>{/snippet}
	<ErrorBoundary name="purchase-choices">
		<PurchaseFields
			order={purchase?.order}
			supplierId={purchase?.order.supplierId ?? shown.record.start?.supplierId}
			{form}
			{lines}
		/>
		{#snippet pending()}<Skeleton class="h-64" />{/snippet}
	</ErrorBoundary>
</FormDialog>
