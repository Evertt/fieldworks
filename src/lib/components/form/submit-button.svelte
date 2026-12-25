<!--
	@component
	A form's submit button: disabled, with a spinner in place of its `icon`, while the form is
	pending. Once it's answered and was refused, the form's first problem is shown
	(`first-problem.svelte.ts`). Other props (`variant`, `size`, `class`, …) go to the button.
-->
<script lang="ts">
	import type { Component } from "svelte";

	import type { ButtonProps } from "#lib/components/ui/button/index.ts";

	import { toFirstProblem } from "./first-problem.svelte.ts";

	let {
		pending = false,
		icon: Icon,
		disabled,
		children,
		...restProps
	}: Omit<ButtonProps, "type" | "href"> & {
		/** Whether the form is submitting; a remote form's `pending` count works too. */
		pending?: boolean | number;
		icon?: Component;
	} = $props();
</script>

<Button
	type="submit"
	disabled={!!pending || disabled}
	{...restProps}
	{@attach toFirstProblem(() => pending)}
>
	{#if pending}
		<Spinner data-icon="inline-start" />
	{:else if Icon}
		<Icon data-icon="inline-start" />
	{/if}
	{@render children?.()}
</Button>
