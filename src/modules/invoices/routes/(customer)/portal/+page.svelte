<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import PageHeader from "#lib/components/page-header.svelte";
	import { getSharedInvoices } from "#modules/invoices/mail.remote.ts";
	const _props: { params: RouteParams<"/(customer)/(modules)/invoices/portal"> } = $props();
	const bills = $derived(await getSharedInvoices());
</script>

<PageHeader title={m.invoices_title()} />
{#each bills as bill (bill.id)}
	<Button
		variant="outline"
		href={resolve("/(customer)/(modules)/invoices/portal/[id]", { id: String(bill.id) })}
		>{bill.number}</Button
	>
{:else}<p>{m.invoices_email_empty()}</p>{/each}
