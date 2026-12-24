<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import SuppliersTable from "#modules/purchasing/list/suppliers-table.svelte";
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

<SuppliersTable {suppliers} />
