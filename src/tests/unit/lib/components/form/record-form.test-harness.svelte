<!--
	@component
	An edit form that checks its record's version, with an input that isn't one of the form's fields,
	as a module's part keeps its own (an order's lines), for `record-form.svelte.spec.ts`.
-->
<script lang="ts">
	import RecordForm from "#lib/components/form/record-form.svelte";

	import { fakeForm } from "./fake-form.ts";

	let { record }: { record: { id: number; version: number } } = $props();

	const form = fakeForm<{ id: string; version: string }>(["id", "version"]);
	// What `formSnapshot()` uses of the fields.
	Object.assign(form.fields, { set: () => {}, value: () => ({}) });
</script>

<RecordForm {form} {record} snapshot="order" submitLabel="Save" done="Saved" cancelHref="/orders">
	<input name="part" value="1" />
</RecordForm>
