<!--
	@component
	Stands in for a record's form that isn't there (`EditedRecord`, while it reads the record afresh;
	an order that can't be edited now): keeps the form's draft (`form-snapshot.ts`) with the history entry, which would drop it
	if the page is left or reloaded meanwhile.
-->
<script lang="ts">
	import { untrack } from "svelte";

	import { holdDraft } from "./form-snapshot.ts";

	let { id }: { /** The form's `snapshot`. */ id: string } = $props();

	holdDraft(untrack(() => id));
</script>
