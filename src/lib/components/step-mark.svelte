<!--
	@component
	The round mark of a step in a stepper (the customer's timeline of an order, the office's progress
	bar): ticked when done, a dot where the record is now, empty ahead of it, a cross where it ended.
	For the eye alone: say the step's `stepLabel()` (`steps.ts`) beside its title.
-->
<script lang="ts">
	import CheckIcon from "@lucide/svelte/icons/check";
	import XIcon from "@lucide/svelte/icons/x";

	import { cn } from "#lib/utils.ts";

	import type { StepState } from "./steps.ts";

	let { state }: { state: StepState } = $props();
</script>

<span
	class={cn(
		"relative flex size-6 shrink-0 items-center justify-center rounded-full border-2",
		state === "done" && "border-primary bg-primary text-primary-foreground",
		state === "current" && "border-primary bg-background text-primary",
		state === "upcoming" && "border-border bg-background",
		state === "ended" && "border-destructive/40 bg-destructive/10 text-destructive",
	)}
	aria-hidden="true"
>
	{#if state === "done"}
		<CheckIcon class="size-3.5" />
	{:else if state === "ended"}
		<XIcon class="size-3.5" />
	{:else if state === "current"}
		<span class="size-2 rounded-full bg-primary"></span>
	{/if}
</span>
