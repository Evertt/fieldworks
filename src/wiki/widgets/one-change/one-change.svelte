<!--
	@component
	The path every form and button follows, from the page that sends a change to the other pages that show it.
-->
<script lang="ts">
	import Sequence from "#wiki/parts/sequence.svelte";

	import { lanes, steps } from "./one-change.ts";
</script>

<Sequence label={m.wiki_change_label()} {lanes} {steps} />
