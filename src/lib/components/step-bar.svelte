<!--
	@component
	The steps of a form that asks one thing at a time (a new order on a phone), as a bar over it: each
	a numbered mark with its name, ticked once it's behind. Those up to `reachable` are buttons that
	go there (`onstep`).
-->
<script lang="ts">
	import { formatNumber } from "#lib/i18n/format.ts";

	import StepMark from "./step-mark.svelte";
	import { stepLabel, type StepState } from "./steps.ts";

	let {
		label,
		steps,
		current,
		reachable,
		onstep,
	}: {
		/** What the steps are of, for screen readers. */
		label: string;
		/** Their names, a word each. */
		steps: string[];
		/** The one shown, from 1. */
		current: number;
		/** The furthest one to go to, from 1. */
		reachable: number;
		onstep: (step: number) => void;
	} = $props();

	const stateOf = (step: number): StepState =>
		step < current ? "done" : step === current ? "current" : "upcoming";
</script>

<nav aria-label={label}>
	<ol class="flex items-start">
		{#each steps as name, index (name)}
			{const step = $derived(index + 1)}
			{const state = $derived(stateOf(step))}
			<li class="relative flex min-w-0 flex-1 justify-center">
				{#if index}
					<!-- From the mark before it to its own. -->
					<span
						class={[
							"absolute top-4.5 right-[calc(50%+1.125rem)] left-[calc(-50%+1.125rem)] h-0.5 rounded-full",
							step <= current ? "bg-primary" : "bg-border",
						]}
						aria-hidden="true"
					></span>
				{/if}
				<button
					type="button"
					class="flex min-h-14 w-full min-w-0 flex-col items-center gap-1 rounded-md pt-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
					disabled={step > reachable}
					aria-current={state === "current" ? "step" : undefined}
					onclick={() => onstep(step)}
				>
					<StepMark {state} number={formatNumber(step)} />
					<span
						class={[
							"max-w-full truncate px-0.5 text-xs",
							state === "current"
								? "font-semibold text-primary"
								: state === "done"
									? "font-medium"
									: "text-muted-foreground",
						]}
					>
						{name}
					</span>
					<span class="sr-only">{stepLabel(state)}</span>
				</button>
			</li>
		{/each}
	</ol>
</nav>
