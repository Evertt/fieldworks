<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import AppBar from "#lib/client/app-bar.svelte";
	import PrintButton from "#lib/components/print-button.svelte";
	import BillingDocument from "#modules/invoices/detail/billing-document.svelte";
	import { getSharedInvoice } from "#modules/invoices/mail.remote.ts";
	let { params }: { params: RouteParams<"/(customer)/(modules)/invoices/portal/[id]"> } = $props();
	const doc = $derived(await getSharedInvoice(Number(params.id)));
</script>

<AppBar
	title={doc.number}
	back={{ href: resolve("/(customer)/(modules)/invoices/portal"), label: m.invoices_title() }}
/>
<div class="print:hidden">
	<PrintButton label={m.invoices_print()} />
</div>
<BillingDocument {doc} editable={false} />
