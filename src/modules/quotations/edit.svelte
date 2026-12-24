<!--
	@component
	Writes a quotation: a new one, a draft (`offer`), or a new version of one that was sent. What it
	chooses from loads when it opens (`edit-fields.svelte`).
-->
<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { lineItems } from "#lib/components/form/line-items.svelte.ts";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import ErrorBoundary from "#lib/errors/error-boundary.svelte";

	import EditFields from "./edit-fields.svelte";
	import { lineRow, newLineRow } from "./line-row.ts";
	import { type getQuotation, saveQuotation } from "./quotations.remote.ts";

	let { offer: latest }: { offer?: Awaited<ReturnType<typeof getQuotation>>["items"][number] } =
		$props();

	const shown = new ShownRecord(() => {
		const offer = latest;
		const from = offer?.lines ?? [];
		return {
			offer,
			version: offer?.logVersion,
			lines: lineItems(() => (from.length ? from.map(lineRow) : [newLineRow()])),
		};
	});
	const { offer, lines } = $derived(shown.record);
	const title = $derived(
		!offer ? m.quotations_new() : offer.state === "draft" ? m.common_edit() : m.quotations_revise(),
	);
	const form = $derived(saveQuotation.for(shown.key));
</script>

<FormDialog
	bind:open={shown.open}
	{title}
	{form}
	hidden={{
		previous: offer ? String(offer.id) : "",
		version: shown.version,
	}}
	description={offer && offer.state !== "draft" ? m.quotations_revision_hint() : undefined}
	done={m.quotations_saved()}
	class="sm:max-w-2xl"
>
	{#snippet trigger(props)}<Button {...props} variant={offer ? "outline" : "default"}
			>{title}</Button
		>{/snippet}
	<ErrorBoundary name="quotation-choices">
		<EditFields {offer} {form} {lines} />
		{#snippet pending()}<Skeleton class="h-64" />{/snippet}
	</ErrorBoundary>
</FormDialog>
