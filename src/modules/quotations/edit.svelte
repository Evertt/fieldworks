<!--
	@component
	Writes a quotation: a new one, a draft (`offer`), or a new version of one that was sent. What it
	chooses from loads when it opens (`edit-fields.svelte`).
-->
<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { lineItems } from "#lib/components/form/line-items.svelte.ts";
	import ErrorBoundary from "#lib/errors/error-boundary.svelte";

	import EditFields from "./edit-fields.svelte";
	import { lineRow, newLineRow } from "./line-row.ts";
	import type { Line } from "./model.ts";
	import { type getQuotation, saveQuotation } from "./quotations.remote.ts";

	let { offer }: { offer?: Awaited<ReturnType<typeof getQuotation>>["items"][number] } = $props();

	const title = $derived(
		!offer ? m.quotations_new() : offer.state === "draft" ? m.common_edit() : m.quotations_revise(),
	);
	const form = $derived(saveQuotation.for(offer?.id ?? "new"));
	// As text, so the rows start over once the saved lines changed, not with every refresh.
	const saved = $derived(JSON.stringify(offer?.lines ?? []));
	const lines = $derived.by(() => {
		const from = JSON.parse(saved) as Line[];
		return lineItems(() => (from.length ? from.map(lineRow) : [newLineRow()]));
	});
</script>

<FormDialog
	{title}
	{form}
	hidden={{ previous: offer ? String(offer.id) : "" }}
	description={offer && offer.state !== "draft" ? m.quotations_revision_hint() : undefined}
	done={m.quotations_saved()}
	class="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
	ondone={() => {
		if (!offer) lines.restart();
	}}
	reset={!offer}
>
	{#snippet trigger(props)}<Button {...props} variant={offer ? "outline" : "default"}
			>{title}</Button
		>{/snippet}
	<ErrorBoundary name="quotation-choices">
		<EditFields {offer} {form} {lines} />
		{#snippet pending()}<Skeleton class="h-64" />{/snippet}
	</ErrorBoundary>
</FormDialog>
