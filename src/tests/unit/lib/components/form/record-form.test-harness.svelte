<!--
	@component
	An edit page's form that checks its record's version (or, without a `record`, the form of a new
	one), with a part that keeps its own rows, for `record-form.svelte.spec.ts`.
-->
<script lang="ts">
	import { refreshAll } from "$app/navigation";

	import EditedRecord from "#lib/components/form/edited-record.svelte";
	import RecordForm from "#lib/components/form/record-form.svelte";

	import type { fakeForm } from "./fake-form.ts";
	import Part from "./record-form.part.test-harness.svelte";

	let {
		form,
		record,
		latest,
		part = true,
	}: {
		form: ReturnType<typeof fakeForm<{ id: string; version: string }>>;
		record?: { id: number; version: number };
		latest?: () => Promise<number>;
		part?: boolean;
	} = $props();
</script>

{#snippet recordForm()}
	<RecordForm {form} {record} snapshot="order" submitLabel="Save" done="Saved" cancelHref="/orders">
		<input aria-label="Description" />
		{#if part}<Part />{/if}
	</RecordForm>
{/snippet}

{#if record}
	{#if latest}
		<EditedRecord type="order" {record} {latest}>{@render recordForm()}</EditedRecord>
	{:else}
		<EditedRecord type="order" {record} refresh={refreshAll}>{@render recordForm()}</EditedRecord>
	{/if}
{:else}
	{@render recordForm()}
{/if}
