<!--
	@component
	A supplier's row action: the dialog that edits it, which starts again from what was saved.
-->
<script lang="ts">
	import type { ComponentProps } from "svelte";

	import SupplierDialog from "../supplier-dialog.svelte";

	let { supplier }: { supplier: NonNullable<ComponentProps<typeof SupplierDialog>["supplier"]> } =
		$props();
</script>

{#key supplier.revision}<SupplierDialog {supplier} />{/key}
