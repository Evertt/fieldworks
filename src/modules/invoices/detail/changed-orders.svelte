<!--
	@component
	A notice above a draft invoice whose orders cost something else by now than it bills, with what
	each went from and to (before VAT), a button that updates the invoice and one that keeps its
	amounts. It can't be issued until one is chosen. It also follows the draft's orders, for changes made while the page is open.
-->
<script lang="ts">
	import RefreshIcon from "@lucide/svelte/icons/refresh-ccw";
	import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
	import { toast } from "svelte-sonner";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import Callout from "#lib/components/callout.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import { formatCents } from "#lib/i18n/index.ts";
	import { OrderLink } from "#lib/orders/components.ts";

	import { getInvoice } from "../invoices.remote.ts";
	import { keepAmounts, updateAmounts } from "./draft.remote.ts";

	let { data }: { data: Awaited<ReturnType<typeof getInvoice>> } = $props();

	const { invoice, changed } = $derived(data);
	/** What's kept is what's shown: the server refuses if it changed since. */
	const total = $derived(changed.reduce((sum, each) => sum + each.total, 0));

	// An engineer's rate is part of their orders' price.
	refreshOnActivity(() => getInvoice(invoice.number).refresh(), {
		types: ["order", "engineer"],
		skip: ({ type, id }) =>
			type === "order" && !invoice.lines.some((line) => String(line.orderId) === id),
	});
</script>

{#if changed.length}
	<Callout
		tone="warning"
		icon={TriangleAlertIcon}
		title={m.invoices_changed_title({ count: changed.length })}
		role="status"
		class="print:hidden"
		data-changed-orders
	>
		<ul>
			{#each changed as { id, number, billed, total } (id)}
				<li class="flex flex-wrap gap-x-2 tabular-nums">
					<OrderLink {number} />
					{m.invoices_amount_change({ from: formatCents(billed), to: formatCents(total) })}
				</li>
			{/each}
		</ul>
		<p class="text-muted-foreground">{m.invoices_changed_description()}</p>
		<Field.FieldError errors={updateAmounts.fields.allIssues()} />
		<Field.FieldError errors={keepAmounts.fields.allIssues()} />
		{#snippet actions()}
			<form
				{...keepAmounts.enhance(async ({ submit }) => {
					if (await submitted(submit)) toast.success(m.invoices_amounts_kept());
				})}
			>
				<input {...keepAmounts.fields.id.as("hidden", String(invoice.id))} />
				<input {...keepAmounts.fields.total.as("hidden", String(total))} />
				<SubmitButton size="sm" variant="outline" pending={keepAmounts.pending}>
					{m.invoices_keep_amounts()}
				</SubmitButton>
			</form>
			<form
				{...updateAmounts.enhance(async ({ submit }) => {
					if (await submitted(submit)) toast.success(m.invoices_amounts_updated());
				})}
			>
				<input {...updateAmounts.fields.id.as("hidden", String(invoice.id))} />
				<SubmitButton size="sm" icon={RefreshIcon} pending={updateAmounts.pending}>
					{m.invoices_update_amounts()}
				</SubmitButton>
			</form>
		{/snippet}
	</Callout>
{/if}
