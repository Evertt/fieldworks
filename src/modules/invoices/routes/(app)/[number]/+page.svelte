<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";
	import BanIcon from "@lucide/svelte/icons/ban";
	import CircleCheckBigIcon from "@lucide/svelte/icons/circle-check-big";
	import FileDownIcon from "@lucide/svelte/icons/file-down";
	import SendIcon from "@lucide/svelte/icons/send";

	import DetailItem from "#lib/components/detail-item.svelte";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import PrintButton from "#lib/components/print-button.svelte";
	import RecordPage from "#lib/components/record-page.svelte";
	import { formatDate, formatDateTime } from "#lib/i18n/index.ts";
	import BillingDocument from "#modules/invoices/detail/billing-document.svelte";
	import ChangedOrders from "#modules/invoices/detail/changed-orders.svelte";
	import ConfirmButton from "#modules/invoices/detail/confirm-button.svelte";
	import DraftEditor from "#modules/invoices/detail/draft-editor.svelte";
	import InvoiceCredits from "#modules/invoices/detail/invoice-credits.svelte";
	import { invoiceStateDisplay } from "#modules/invoices/display.ts";
	import { issueInvoice, markPaid, voidInvoice } from "#modules/invoices/invoice-status.remote.ts";
	import { canChange, isEditable } from "#modules/invoices/invoice.ts";
	import { getInvoice } from "#modules/invoices/invoices.remote.ts";
	import { sendInvoice } from "#modules/invoices/mail.remote.ts";

	let { params }: { params: RouteParams<"/(app)/(modules)/invoices/[number]"> } = $props();

	const data = $derived(await getInvoice(params.number));
	const invoice = $derived(data.invoice);
	const editable = $derived(isEditable(invoice.status));
</script>

<RecordPage
	title={invoice.number}
	subtitle={m.invoices_for({ customer: invoice.customer.name })}
	list={{ label: m.invoices_title(), href: resolve("/(app)/(modules)/invoices") }}
	subject={{ type: "invoice", id: invoice.id }}
	printMain
>
	{#snippet badges()}
		<EnumBadge display={invoiceStateDisplay} value={invoice.state} />
	{/snippet}
	{#snippet actions()}
		<PrintButton label={m.invoices_print()} variant="outline" />
		<Button
			variant="outline"
			href={resolve("/(app)/(modules)/invoices/[number]/pdf", { number: invoice.number })}
			download="{invoice.number}.pdf"
			data-sveltekit-reload
		>
			<FileDownIcon data-icon="inline-start" />
			{m.invoices_download_pdf()}
		</Button>
		{#if invoice.status === "sent" || invoice.status === "paid"}
			<ConfirmButton
				form={sendInvoice}
				id={String(invoice.id)}
				icon={SendIcon}
				label={m.invoices_email_action()}
				title={m.invoices_email_action()}
				description={m.invoices_email_confirm({ address: invoice.customer.email })}
				done={m.invoices_email_done()}
			/>
		{/if}
		{#if canChange(invoice.status, "void")}
			<ConfirmButton
				form={voidInvoice}
				id={String(invoice.id)}
				label={m.invoices_void()}
				icon={BanIcon}
				variant="destructive"
				title={m.invoices_void_title({ number: invoice.number })}
				description={invoice.status === "draft"
					? m.invoices_void_draft_description()
					: m.invoices_void_sent_description()}
				done={m.invoices_voided()}
			/>
		{/if}
		{#if canChange(invoice.status, "paid")}
			<ConfirmButton
				form={markPaid}
				id={String(invoice.id)}
				label={m.invoices_mark_paid()}
				icon={CircleCheckBigIcon}
				title={m.invoices_mark_paid_title({ number: invoice.number })}
				description={m.invoices_mark_paid_description({ customer: invoice.customer.name })}
				done={m.invoices_marked_paid()}
			/>
		{/if}
		{#if canChange(invoice.status, "sent")}
			<ConfirmButton
				form={issueInvoice}
				id={String(invoice.id)}
				label={m.invoices_issue()}
				icon={SendIcon}
				title={m.invoices_issue_title({ number: invoice.number })}
				description={m.invoices_issue_description()}
				done={m.invoices_issued()}
			/>
		{/if}
	{/snippet}
	{#snippet main()}
		{#if editable}
			<ChangedOrders {data} />
		{/if}
		<BillingDocument
			doc={{ ...invoice, kind: "invoice", organization: data.organization, totals: data.totals }}
			{editable}
		/>
	{/snippet}
	{#snippet side()}
		{#if editable}
			<DraftEditor {invoice} />
		{:else}
			<Card.Root>
				<Card.Header>
					<Card.Title>{m.invoices_history()}</Card.Title>
				</Card.Header>
				<Card.Content>
					<dl class="grid grid-cols-2 gap-4">
						<DetailItem label={m.invoices_column_created()} value={formatDate(invoice.createdAt)} />
						<DetailItem
							label={m.invoices_column_issued()}
							value={invoice.issuedOn && formatDate(invoice.issuedOn)}
						/>
						<DetailItem
							label={m.invoices_column_due()}
							value={invoice.dueOn && formatDate(invoice.dueOn)}
						/>
						<DetailItem
							label={m.invoices_payment_term()}
							value={m.invoices_days({ count: invoice.paymentTermDays })}
						/>
						<DetailItem
							label={m.invoices_paid()}
							value={invoice.paidOn && formatDate(invoice.paidOn)}
						/>
						{#if invoice.voidedAt}
							<DetailItem label={m.invoices_voided_at()} value={formatDateTime(invoice.voidedAt)} />
						{/if}
					</dl>
				</Card.Content>
			</Card.Root>
			{#if invoice.status !== "void" || data.credits.notes.length}
				<InvoiceCredits {data} />
			{/if}
		{/if}
	{/snippet}
</RecordPage>
