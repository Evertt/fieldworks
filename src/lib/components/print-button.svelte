<!--
	@component
	The button that prints the page (`<PrintSheet>`), or does what `onclick` says to print it, or the
	link (`href`) to a page that's there to be printed. The
	mobile app has none: a phone's webview can't print. With `icon` only the printer, its label for
	screen readers.
-->
<script lang="ts">
	import PrinterIcon from "@lucide/svelte/icons/printer";
	import type { ComponentProps } from "svelte";

	let {
		label,
		icon = false,
		href,
		size = "default",
		onclick = href ? undefined : () => window.print(),
		...button
	}: {
		label: string;
		icon?: boolean;
		href?: string;
		size?: "default" | "sm";
		onclick?: () => void;
	} & Pick<ComponentProps<typeof Button>, "variant" | "disabled"> = $props();
</script>

{#if !__MOBILE_BACKEND__}
	<Button
		{...button}
		{href}
		type="button"
		size={icon ? "icon" : size}
		aria-label={icon ? label : undefined}
		{onclick}
	>
		<PrinterIcon
			class={icon ? "size-5" : undefined}
			data-icon={icon ? undefined : "inline-start"}
		/>
		{#if !icon}{label}{/if}
	</Button>
{/if}
