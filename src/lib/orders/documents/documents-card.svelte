<!--
	@component
	An order's documents (`<DocumentsCard>`): on its page in the office, which says which ones the
	customer sees too, and on the engineer's and the customer's, once there are any for them.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import DocumentsCard from "#lib/components/documents-card.svelte";
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";

	import {
		addDocument,
		deleteDocument,
		editDocument,
		getOrderDocuments,
	} from "./documents.remote.ts";

	let { number, office = false }: { number: string; office?: boolean } = $props();

	const data = $derived(await getOrderDocuments(number));

	// Live: a document added, renamed or deleted elsewhere (logged on the order).
	refreshOnRecordChange(
		() => ({ type: "order", id: data.orderId }),
		() => getOrderDocuments(number).refresh(),
	);
</script>

<DocumentsCard
	documents={data.documents}
	title={m.orders_documents()}
	href={(id) => resolve("/documents/order/[id]", { id: String(id) })}
	office={office
		? {
				description: m.orders_documents_hint(),
				add: addDocument,
				parent: { orderId: String(data.orderId) },
				edit: editDocument,
				remove: deleteDocument,
			}
		: undefined}
>
	{#snippet beside(document)}
		<span class="text-xs text-muted-foreground"
			>{document.customerVisible ? m.orders_share_document() : m.orders_private_document()}</span
		>
	{/snippet}
	{#snippet fields(form, document)}
		<CheckboxField
			field={form.customerVisible}
			label={m.orders_share_document()}
			checked={document?.customerVisible}
		/>
	{/snippet}
</DocumentsCard>
