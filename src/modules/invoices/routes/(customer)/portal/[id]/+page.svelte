<script lang="ts">
	import type { RouteParams } from "$app/types";

	import PageHeader from "#lib/components/page-header.svelte";
	import PrintButton from "#lib/components/print-button.svelte";
	import BillingDocument from "#modules/invoices/detail/billing-document.svelte";
	import { getSharedInvoice } from "#modules/invoices/mail.remote.ts";
	let { params }: { params: RouteParams<"/(customer)/(modules)/invoices/portal/[id]"> } = $props();
	const doc = $derived(await getSharedInvoice(Number(params.id)));
</script>

<div class="print:hidden">
	<PageHeader title={doc.number} />
	<PrintButton label={m.invoices_print()} />
</div>
<BillingDocument {doc} editable={false} />
