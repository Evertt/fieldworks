<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import AppBar from "#lib/client/app-bar.svelte";
	import { getSharedInvoices } from "#modules/invoices/mail.remote.ts";
	const _props: { params: RouteParams<"/(customer)/(modules)/invoices/portal"> } = $props();
	const bills = $derived(await getSharedInvoices());
</script>

<AppBar
	title={m.invoices_title()}
	back={{ href: resolve("/(customer)/portal/more"), label: m.client_tab_more() }}
/>
{#each bills as bill (bill.id)}
	<Button
		variant="outline"
		href={resolve("/(customer)/(modules)/invoices/portal/[id]", { id: String(bill.id) })}
		>{bill.number}</Button
	>
{:else}<p>{m.invoices_email_empty()}</p>{/each}
