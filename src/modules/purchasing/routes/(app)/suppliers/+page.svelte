<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import { formatNumber } from "#lib/i18n/index.ts";
	import { getSuppliers } from "#modules/purchasing/purchasing.remote.ts";
	import SupplierDialog from "#modules/purchasing/supplier-dialog.svelte";

	const _props: { params: RouteParams<"/(app)/(modules)/purchasing/suppliers"> } = $props();

	const suppliers = $derived(await getSuppliers());
	refreshOnActivity(() => getSuppliers().refresh(), { types: ["supplier", "purchase_order"] });
</script>

<PageHeader
	title={m.purchasing_suppliers()}
	breadcrumbs={[
		{ label: m.purchasing_title(), href: resolve("/(app)/(modules)/purchasing") },
		{ label: m.purchasing_suppliers() },
	]}
>
	{#snippet actions()}<SupplierDialog />{/snippet}
</PageHeader>

{#if suppliers.length}
	<Card.Root class="py-0">
		<Table.Root>
			<Table.Header>
				<Table.Row>
					<Table.Head>{m.purchasing_supplier_name()}</Table.Head>
					<Table.Head>{m.purchasing_contact()}</Table.Head>
					<Table.Head>{m.purchasing_email()}</Table.Head>
					<Table.Head>{m.purchasing_phone()}</Table.Head>
					<Table.Head class="text-right">{m.purchasing_orders_count()}</Table.Head>
					<Table.Head></Table.Head>
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each suppliers as supplier (supplier.id + "-" + supplier.revision)}
					<Table.Row data-supplier={supplier.name}>
						<Table.Cell>
							<span class="font-medium">{supplier.name}</span>
							{#if supplier.city}
								<span class="block text-sm text-muted-foreground">{supplier.city}</span>
							{/if}
						</Table.Cell>
						<Table.Cell>{supplier.contactName ?? "—"}</Table.Cell>
						<Table.Cell>
							{#if supplier.email}
								<a class="hover:underline" href={`mailto:${supplier.email}`}>{supplier.email}</a>
							{:else}—{/if}
						</Table.Cell>
						<Table.Cell>
							{#if supplier.phone}
								<a class="hover:underline" href={`tel:${supplier.phone}`}>{supplier.phone}</a>
							{:else}—{/if}
						</Table.Cell>
						<Table.Cell class="text-right tabular-nums">{formatNumber(supplier.orders)}</Table.Cell>
						<Table.Cell class="text-right"><SupplierDialog {supplier} /></Table.Cell>
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</Card.Root>
{:else}
	<p class="text-muted-foreground">{m.purchasing_suppliers_none()}</p>
{/if}
