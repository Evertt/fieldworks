<!--
	@component
	The materials running low that nobody ordered yet, by who sold them last, each group with a button
	that starts an order for it. Nothing while there's enough of everything.
-->
<script lang="ts">
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import { formatNumber } from "#lib/i18n/format.ts";
	import {
		lowStockThreshold,
		stockLevel,
		stockLevelDisplay,
	} from "#modules/materials/api/components.ts";
	import { formatQuantity } from "#modules/materials/api/quantity.ts";

	import type { StartingLine } from "./line-row.ts";
	import { MAX_LINES } from "./model.ts";
	import PurchaseDialog from "./purchase-dialog.svelte";
	import { getToReorder } from "./purchasing.remote.ts";

	let { onsaved }: { onsaved: (number: string) => void } = $props();

	const low = $derived(await getToReorder());
	const groups = $derived([...Map.groupBy(low.materials, (each) => each.supplierId)]);
	let open = $state(false);
	let start = $state.raw<{ supplierId: number | null; lines: StartingLine[] }>();
	function reorder([supplierId, materials]: (typeof groups)[number]) {
		start = {
			supplierId,
			lines: materials.slice(0, MAX_LINES).map((each) => ({
				materialId: each.id,
				// To twice what counts as low.
				quantity: Math.ceil(2 * lowStockThreshold(each.unit) - each.stock),
				unitCost: each.unitCost ?? 0,
			})),
		};
		open = true;
	}
</script>

<!-- Stay mounted even if the last low-stock suggestion disappears during an edit. -->
<PurchaseDialog bind:open {start} {onsaved} />

{#if groups.length}
	<Card.Root data-reorder>
		<Card.Header>
			<Card.Title>{m.purchasing_reorder()}</Card.Title>
			<Card.Description>{m.purchasing_reorder_description()}</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-6">
			{#each groups as [supplierId, materials] (supplierId)}
				{const supplier = $derived(materials[0].supplier)}
				<div class="flex flex-col gap-3">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h3 class="font-medium">{supplier ?? m.purchasing_reorder_unknown()}</h3>
						<Button variant="outline" onclick={() => reorder([supplierId, materials])}
							>{supplier ? m.purchasing_reorder_buy({ supplier }) : m.purchasing_new()}</Button
						>
					</div>
					<ul class="grid gap-x-8 gap-y-2 2xl:grid-cols-2">
						{#each materials as each (each.id)}
							<li class="flex items-center justify-between gap-3 text-sm">
								<span class="min-w-0 truncate">{each.name}</span>
								<span class="flex shrink-0 items-center gap-2 text-muted-foreground">
									{m.purchasing_in_stock({ quantity: formatQuantity(each.stock, each.unit) })}
									<EnumBadge
										display={stockLevelDisplay}
										value={stockLevel(each.stock, each.unit)}
									/>
								</span>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
			{#if low.more}
				<p class="text-sm text-muted-foreground">
					{m.purchasing_reorder_more({ count: formatNumber(low.materials.length) })}
				</p>
			{/if}
		</Card.Content>
	</Card.Root>
{/if}
