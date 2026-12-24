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
	import type { Line } from "./model.ts";
	import { type getQuotation, saveQuotation } from "./quotations.remote.ts";

	let { offer: latest }: { offer?: Awaited<ReturnType<typeof getQuotation>>["items"][number] } =
		$props();

	const shown = new ShownRecord(() => latest);
	const offer = $derived(shown.record);
	const title = $derived(
		!offer ? m.quotations_new() : offer.state === "draft" ? m.common_edit() : m.quotations_revise(),
	);
	// A form of its own per version: what was typed on an older one never goes in as a newer.
	const form = $derived(saveQuotation.for(offer ? `${offer.id}-${offer.logVersion}` : "new"));
	// As text, so the rows start over with each version, not with every refresh.
	const saved = $derived(JSON.stringify({ version: offer?.logVersion, lines: offer?.lines ?? [] }));
	const lines = $derived.by(() => {
		const { lines: from } = JSON.parse(saved) as { lines: Line[] };
		return lineItems(() => (from.length ? from.map(lineRow) : [newLineRow()]));
	});
</script>

<FormDialog
	bind:open={shown.open}
	{title}
	{form}
	hidden={{
		previous: offer ? String(offer.id) : "",
		version: String(offer?.logVersion ?? 0),
	}}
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
