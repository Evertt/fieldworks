<!--
	@component
	The buttons of a new order's steps on a phone: back (or cancel, on the first), and on (or create,
	on the last). At the foot, over the tab bar, in reach while the step scrolls; above them what
	became of sending it.
-->
<script lang="ts">
	import { footBar } from "#lib/components/foot-bar.ts";
	import SubmitButton from "#lib/components/form/submit-button.svelte";

	import { orderSteps } from "./order-steps.ts";

	let {
		step,
		onstep,
		cancelHref,
		incomplete,
		blocked,
		pending,
		unconfirmed,
		problems,
		class: className,
	}: {
		/** The step shown, from 1. */
		step: number;
		onstep: (step: number) => void;
		cancelHref: string;
		/** Whether the step still needs an answer before the next one. */
		incomplete: boolean;
		/** Whether the order can't be sent now. */
		blocked: boolean;
		pending: boolean;
		/** Whether it was sent without hearing if it was made. */
		unconfirmed: boolean;
		/** How many fields were refused. */
		problems: number;
		class?: string;
	} = $props();

	const last = $derived(step === orderSteps.length);
</script>

<div
	class={[
		"sticky bottom-(--tab-bar-height) z-10 -mx-4 mt-auto flex flex-col gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur",
		className,
	]}
	{@attach footBar}
>
	{#if unconfirmed && !pending}
		<p class="text-sm font-medium" role="status">{m.orders_creation_unknown()}</p>
	{/if}
	{#if problems}
		<p class="text-sm font-medium text-destructive" role="status">
			{m.common_form_problems({ count: problems })}
		</p>
	{/if}
	<div class="flex gap-3">
		{#if step === 1}
			<!-- `data-back`: the app goes back to the page before, so a swipe doesn't reopen the form. -->
			<Button variant="outline" size="lg" class="h-12" href={cancelHref} data-back>
				{m.common_cancel()}
			</Button>
		{:else}
			<Button
				type="button"
				variant="outline"
				size="lg"
				class="h-12"
				onclick={() => onstep(step - 1)}
			>
				{m.orders_steps_back()}
			</Button>
		{/if}
		{#if !last}
			<Button
				type="button"
				size="lg"
				class="h-12 flex-1"
				disabled={incomplete}
				onclick={() => onstep(step + 1)}
			>
				{m.orders_steps_next()}
			</Button>
		{/if}
		<!-- Always there, to find a refused field on another step; off, so Enter sends nothing early. -->
		<SubmitButton
			{pending}
			disabled={!last || blocked}
			size="lg"
			class={["h-12 flex-1", !last && "hidden"]}
		>
			{m.orders_create()}
		</SubmitButton>
	</div>
</div>
