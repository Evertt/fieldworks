<!--
	@component
	A sequence diagram: a column per lane, and the steps below each other as arrows between them, or a
	box for what a lane does by itself. It's an ordered list, so it reads without seeing it, and on a
	phone, where the columns don't fit, each step says who to whom above its text instead.
-->
<script lang="ts">
	import { cn } from "#lib/utils.ts";

	import { type Lane, type Step, stepColumns } from "./sequence.ts";
	import TermText from "./term-text.svelte";
	import Term from "./term.svelte";

	let {
		label,
		lanes,
		steps,
	}: {
		/** What the diagram shows. */ label: string;
		lanes: readonly Lane[];
		steps: readonly Step[];
	} = $props();
</script>

{#snippet laneName(lane: Lane)}
	{#if lane.term}<Term id={lane.term} cover>{lane.name()}</Term>{:else}{lane.name()}{/if}
{/snippet}

<figure
	class="not-prose @container my-6 rounded-xl border bg-card p-3 text-card-foreground sm:p-4"
	aria-label={label}
	data-testid="sequence"
>
	<div
		class="flex flex-wrap gap-2 @xl:grid @xl:grid-cols-(--lanes) @xl:gap-0"
		style="--lanes: repeat({lanes.length}, minmax(0, 1fr))"
	>
		{#each lanes as lane, index (index)}
			<div
				class={cn(
					"relative flex items-center justify-center rounded-lg border px-2 py-2.5 text-center text-sm leading-tight font-semibold @xl:mx-1.5",
					lane.accent ? "border-primary bg-primary text-primary-foreground" : "bg-muted",
				)}
			>
				{@render laneName(lane)}
			</div>
		{/each}
	</div>
	<div class="relative mt-3 @xl:mt-0 @xl:pt-4 @xl:pb-2">
		<!-- The lanes' lines, behind the steps. -->
		<div
			class="absolute inset-0 hidden @xl:grid"
			style="grid-template-columns: repeat({lanes.length}, minmax(0, 1fr))"
			aria-hidden="true"
		>
			{#each lanes as _, index (index)}
				<span class="mx-auto w-px bg-border"></span>
			{/each}
		</div>
		<ol
			class="relative space-y-3 @xl:grid @xl:grid-cols-(--halves) @xl:space-y-0 @xl:gap-y-3"
			style="--halves: repeat({lanes.length * 2}, minmax(0, 1fr))"
		>
			{#each steps as step, index (index)}
				{const columns = $derived(stepColumns(step))}
				{const own = $derived(step.from === step.to)}
				{const right = $derived(step.to > step.from)}
				<li
					class={cn(
						"border-l-2 pl-3 text-sm leading-snug @xl:col-(--span) @xl:border-0 @xl:pl-0 @xl:text-center @xl:text-[0.8125rem]",
						step.dashed ? "border-dashed" : "border-primary",
						own &&
							"@xl:mx-1.5 @xl:rounded-lg @xl:border @xl:border-solid @xl:border-border @xl:bg-muted @xl:px-2 @xl:py-2",
						own &&
							lanes[step.from].accent &&
							"@xl:border-primary @xl:bg-primary @xl:text-primary-foreground",
					)}
					style="--span: {columns.start} / {columns.end}"
				>
					<span class="block text-xs text-muted-foreground @xl:sr-only">
						{own
							? lanes[step.from].name()
							: m.wiki_seq_to({ from: lanes[step.from].name(), to: lanes[step.to].name() })}
					</span>
					<span class={cn(!own && "@xl:mx-1.5 @xl:inline-block @xl:bg-card @xl:px-1")}>
						<TermText text={step.text()} />
					</span>
					{#if !own}
						<svg
							class={cn(
								"hidden h-2.5 w-full overflow-visible @xl:block",
								step.dashed ? "text-muted-foreground" : "text-foreground",
							)}
							aria-hidden="true"
						>
							<line
								x1="0"
								x2="100%"
								y1="5"
								y2="5"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-dasharray={step.dashed ? "5 4" : undefined}
							/>
							<svg x={right ? "100%" : "0"} class="overflow-visible">
								<polygon points={right ? "0,5 -8,1 -8,9" : "0,5 8,1 8,9"} fill="currentColor" />
							</svg>
						</svg>
					{/if}
				</li>
			{/each}
		</ol>
	</div>
</figure>
