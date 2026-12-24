<!--
	@component
	The submit and cancel buttons at the bottom of a form, with how many fields were refused
	(`problems`). They stay in view at the foot of the screen while a long form is scrolled, and
	notifications show above them (`app-toaster.svelte`), so none covers the submit button.
-->
<script lang="ts">
	import SubmitButton from "./submit-button.svelte";

	let {
		pending = false,
		submitLabel = m.common_save(),
		cancelHref,
		problems = 0,
	}: {
		/** Whether the form is submitting; a remote form's `pending` count works too. */
		pending?: boolean | number;
		submitLabel?: string;
		cancelHref?: string;
		/** How many of the form's fields were refused. */
		problems?: number;
	} = $props();

	/** Tells the notifications how much room the bar takes at the foot. */
	function keepClear(bar: HTMLElement) {
		const root = document.documentElement.style;
		const observer = new ResizeObserver(() =>
			root.setProperty("--form-actions-height", `${bar.offsetHeight}px`),
		);
		observer.observe(bar);
		return () => {
			observer.disconnect();
			root.removeProperty("--form-actions-height");
		};
	}
</script>

<div
	class="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur"
	data-form-actions
	{@attach keepClear}
>
	<p class="mr-auto text-sm font-medium text-destructive" role="status">
		{#if problems}{m.common_form_problems({ count: problems })}{/if}
	</p>
	{#if cancelHref}
		<Button variant="ghost" href={cancelHref}>{m.common_cancel()}</Button>
	{/if}
	<SubmitButton {pending}>{submitLabel}</SubmitButton>
</div>
