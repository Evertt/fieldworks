<!--
	@component
	A part of a form that keeps its value outside the form's fields, as an order's lines do.
-->
<script lang="ts">
	import { partSnapshot } from "#lib/components/form/form-snapshot.ts";

	let quantity = $state("1");
	partSnapshot<string>({
		id: "part",
		capture: () => (quantity === "1" ? null : quantity),
		restore: (value) => (quantity = value),
	});
</script>

<input aria-label="Quantity" bind:value={quantity} />
