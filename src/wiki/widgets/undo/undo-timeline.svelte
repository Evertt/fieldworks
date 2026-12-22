<!--
	@component
	When an Undo still works: the window after a change (or a delete) as a line, its moments read
	from the app's constants (`undo-timeline.ts`). Slide the moment the Undo arrives and see what it
	does: put back while the toast offers it, still put back in the server's grace (an Undo pressed at
	the last moment, on its way), too late after.
-->
<script lang="ts">
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import CircleXIcon from "@lucide/svelte/icons/circle-x";

	import { UNDO_SECONDS } from "#lib/activity/undo.ts";
	import FilterChips from "#lib/components/filter-chips.svelte";
	import { formatNumber } from "#lib/i18n/format.ts";
	import { cn } from "#lib/utils.ts";
	import Diagram from "#wiki/parts/diagram.svelte";

	import {
		keptMinutes,
		momentAt,
		serverStops,
		timelineEnd,
		timelineMarks,
		type UndoKind,
		undoOutcome,
	} from "./undo-timeline.ts";

	const id = $props.id();

	let kind = $state<UndoKind>("change");
	let seconds = $state(12);

	const outcome = $derived(undoOutcome(kind, seconds));
	const moment = $derived(momentAt(seconds));

	// The drawing: the line from the change to past the window, its bands above, the record below.
	const width = 480;
	const line = { left: 16, right: 464, y: 70 };
	const x = (at: number) => line.left + ((line.right - line.left) * at) / timelineEnd;
	const band = { top: 36, height: 22 };
	const record = { top: 96, height: 24 };
	const height = record.top + record.height + 8;
</script>

<figure class="not-prose @container my-6 rounded-xl border bg-card p-3 text-card-foreground sm:p-4">
	<FilterChips
		label={m.wiki_undo_kind()}
		options={[
			{ label: m.wiki_undo_kind_change(), value: "change" },
			{ label: m.wiki_undo_kind_delete(), value: "delete" },
		]}
		value={kind}
		onchange={(chosen) => {
			if (chosen === "change" || chosen === "delete") kind = chosen;
		}}
	/>

	<div class="mt-3 w-full [&>svg]:my-0">
		<Diagram viewBox="0 0 {width} {height}" label={m.wiki_undo_timeline_diagram()}>
			<!-- The toast's window and the server's grace. -->
			<rect
				x={x(0)}
				y={band.top}
				width={x(UNDO_SECONDS) - x(0)}
				height={band.height}
				rx="6"
				class="fill-primary/15 stroke-primary"
			/>
			<text
				x={(x(0) + x(UNDO_SECONDS)) / 2}
				y={band.top + band.height / 2}
				text-anchor="middle"
				dominant-baseline="central"
				font-size="13"
				class="fill-foreground"
			>
				{m.wiki_undo_band_toast()}
			</text>
			<rect
				x={x(UNDO_SECONDS)}
				y={band.top}
				width={x(serverStops) - x(UNDO_SECONDS)}
				height={band.height}
				rx="6"
				class="fill-muted stroke-border"
			/>
			<!-- The marks, with what happens there. -->
			<line
				x1={line.left}
				x2={line.right}
				y1={line.y}
				y2={line.y}
				class="stroke-border"
				stroke-width="2"
			/>
			{#each timelineMarks as mark, index (mark.at)}
				<line
					x1={x(mark.at)}
					x2={x(mark.at)}
					y1={line.y - 5}
					y2={line.y + 5}
					class="stroke-muted-foreground"
					stroke-width="2"
				/>
				<!-- On one row: the toast's end left of its mark, the server's right of its own. -->
				<text
					x={x(mark.at) + (index === 1 ? -4 : index === 2 ? 4 : 0)}
					y="26"
					text-anchor={index === 1 ? "end" : "start"}
					font-size="12"
					class="fill-muted-foreground"
				>
					{mark.label({ seconds: formatNumber(mark.at) })}
				</text>
			{/each}
			<!-- The record as changed, or a deleted one's copy, both past the line's end. -->
			<rect
				x={x(0)}
				y={record.top}
				width={line.right - x(0)}
				height={record.height}
				rx="6"
				stroke-dasharray={kind === "delete" ? "5 4" : undefined}
				class={kind === "delete"
					? "fill-transparent stroke-muted-foreground"
					: "fill-muted stroke-border"}
			/>
			<text
				x={x(0) + 8}
				y={record.top + record.height / 2}
				dominant-baseline="central"
				font-size="12"
				class="fill-foreground"
			>
				{kind === "delete"
					? m.wiki_undo_record_deleted({ minutes: keptMinutes() })
					: m.wiki_undo_record_changed()}
			</text>
			<!-- The moment the Undo arrives, between the texts of the band and the record. -->
			<line
				x1={x(seconds)}
				x2={x(seconds)}
				y1={band.top + band.height}
				y2={record.top}
				stroke-width="2"
				class={outcome.undone ? "stroke-primary" : "stroke-destructive"}
			/>
			<circle
				cx={x(seconds)}
				cy={line.y}
				r="7"
				class={outcome.undone ? "fill-primary" : "fill-destructive"}
				data-moment={moment}
			/>
		</Diagram>
	</div>

	<div class="mt-3 grid gap-1.5">
		<label for="{id}-at" class="text-sm font-medium">
			{m.wiki_undo_arrives({ seconds: formatNumber(seconds) })}
		</label>
		<input
			id="{id}-at"
			type="range"
			min="0"
			max={timelineEnd}
			step="1"
			bind:value={seconds}
			class="w-full accent-primary"
		/>
	</div>

	<p
		class={cn(
			"mt-3 flex items-start gap-2 rounded-lg border p-3 text-sm",
			outcome.undone ? "border-primary/30 bg-primary/5" : "border-destructive/30 bg-destructive/5",
		)}
		aria-live="polite"
		data-outcome={outcome.undone ? "undone" : "stays"}
	>
		{#if outcome.undone}
			<CircleCheckIcon class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
		{:else}
			<CircleXIcon class="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
		{/if}
		<span>{outcome.text}</span>
	</p>
</figure>
