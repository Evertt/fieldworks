<!--
	@component
	Opens a done order's work order as a PDF, for whoever may have it (`/work-orders/<id>`), in every
	shell.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import FileTextIcon from "@lucide/svelte/icons/file-text";

	let { orderId, size }: { orderId: number; size?: "lg" } = $props();
</script>

<Button
	href={resolve("/work-orders/[id]", { id: String(orderId) })}
	target="_blank"
	variant="outline"
	{size}
	data-work-order-pdf
>
	<FileTextIcon data-icon="inline-start" />
	{m.orders_pdf_open()}
</Button>
