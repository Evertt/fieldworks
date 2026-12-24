<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import FilterChips from "#lib/components/filter-chips.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import { formatCents, formatDate } from "#lib/i18n/index.ts";
	import { purchaseStatusDisplay } from "#modules/purchasing/display.ts";
	import { purchaseStatuses, type PurchaseStatus } from "#modules/purchasing/model.ts";
	import PurchaseDialog from "#modules/purchasing/purchase-dialog.svelte";
	import { getPurchases, getToReorder } from "#modules/purchasing/purchasing.remote.ts";
	import ReorderCard from "#modules/purchasing/reorder-card.svelte";

	const _props: { params: RouteParams<"/(app)/(modules)/purchasing"> } = $props();

	const views: Record<string, { label: () => string; statuses: readonly PurchaseStatus[] }> = {
		open: { label: m.purchasing_show_open, statuses: ["draft", "ordered"] },
		done: { label: m.purchasing_show_done, statuses: ["received"] },
		all: { label: m.purchasing_show_all, statuses: purchaseStatuses },
	};
	const view = $derived.by(() => {
		const show = page.url.searchParams.get("show") ?? "open";
		return Object.hasOwn(views, show) ? show : "open";
	});
	const here = resolve("/(app)/(modules)/purchasing");
	const statuses = $derived([...views[view].statuses]);
	const purchases = $derived(await getPurchases(statuses));

	refreshOnActivity(
		() => Promise.all([getPurchases(statuses).refresh(), getToReorder().refresh()]),
		{ types: ["purchase_order", "supplier", "material"] },
	);

	const open = (number: string) =>
		goto(resolve("/(app)/(modules)/purchasing/[number]", { number }));
</script>

<PageHeader title={m.purchasing_title()} description={m.purchasing_description()}>
	{#snippet actions()}
		<Button variant="outline" href={resolve("/(app)/(modules)/purchasing/sales")}>
			{m.purchasing_sales()}
		</Button>
		<Button variant="outline" href={resolve("/(app)/(modules)/purchasing/suppliers")}>
			{m.purchasing_suppliers()}
		</Button>
		<PurchaseDialog label={m.purchasing_new()} onsaved={open} />
	{/snippet}
</PageHeader>

<ReorderCard onsaved={open} />

<FilterChips
	label={m.purchasing_show()}
	value={view}
	options={Object.entries(views).map(([value, { label }]) => ({
		value,
		label: label(),
		href: value === "open" ? here : `${here}?show=${value}`,
	}))}
/>

{#if purchases.length}
	<Card.Root class="py-0">
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head>{m.purchasing_number()}</Table.Head>
					<Table.Head>{m.purchasing_supplier()}</Table.Head>
					<Table.Head>{m.purchasing_status()}</Table.Head>
					<Table.Head>{m.purchasing_expected()}</Table.Head>
					<Table.Head class="text-right">{m.purchasing_total()}</Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each purchases as purchase (purchase.id)}
					<Table.Row data-purchase={purchase.number}>
						<Table.Cell>
							<a
								class="font-medium underline-offset-4 hover:underline"
								href={resolve("/(app)/(modules)/purchasing/[number]", {
									number: purchase.number,
								})}>{purchase.number}</a
							>
						</Table.Cell>
						<Table.Cell>{purchase.supplier}</Table.Cell>
						<Table.Cell>
							<EnumBadge display={purchaseStatusDisplay} value={purchase.status} />
						</Table.Cell>
						<Table.Cell>
							{purchase.expectedOn ? formatDate(purchase.expectedOn) : "—"}
						</Table.Cell>
						<Table.Cell class="text-right tabular-nums">{formatCents(purchase.total)}</Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</Card.Root>
{:else}
	<p class="text-muted-foreground">{m.purchasing_none()}</p>
{/if}
