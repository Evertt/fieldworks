<!--
	@component
	The main workflow, from a customer's report to the invoice, across the places where people work.
-->
<script lang="ts">
	import Sequence from "#wiki/parts/sequence.svelte";

	import { lanes, steps } from "./report-to-invoice.ts";
</script>

<Sequence label={m.wiki_flow_label()} {lanes} {steps} />
