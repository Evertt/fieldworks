<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import AppBar from "#lib/shells/app-bar.svelte";
	import { getSharedInvoices } from "#modules/invoices/mail.remote.ts";
	const _props: { params: RouteParams<"/(mobile)/(customer)/(modules)/invoices/portal"> } =
		$props();
	const bills = $derived(await getSharedInvoices());
</script>

<AppBar
	title={m.invoices_title()}
	back={{ href: resolve("/(mobile)/(customer)/portal/more"), label: m.client_tab_more() }}
/>
{#each bills as bill (bill.id)}
	<Button
		variant="outline"
		href={resolve("/(mobile)/(customer)/(modules)/invoices/portal/[id]", { id: String(bill.id) })}
		>{bill.number}</Button
	>
{:else}<p>{m.invoices_email_empty()}</p>{/each}
