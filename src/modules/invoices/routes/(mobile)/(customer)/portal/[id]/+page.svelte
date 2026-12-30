<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import PrintButton from "#lib/components/print-button.svelte";
	import AppBar from "#lib/shells/app-bar.svelte";
	import BillingDocument from "#modules/invoices/detail/billing-document.svelte";
	import { getSharedInvoice } from "#modules/invoices/mail.remote.ts";
	let { params }: { params: RouteParams<"/(mobile)/(customer)/(modules)/invoices/portal/[id]"> } =
		$props();
	const doc = $derived(await getSharedInvoice(Number(params.id)));
</script>

<AppBar
	title={doc.number}
	back={{
		href: resolve("/(mobile)/(customer)/(modules)/invoices/portal"),
		label: m.invoices_title(),
	}}
/>
<div class="print:hidden">
	<PrintButton label={m.invoices_print()} />
</div>
<BillingDocument {doc} editable={false} />
