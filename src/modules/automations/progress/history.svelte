<!--
	@component
	The statuses an order got, newest first: how it stands on top, with its note, when and (where the
	reader may know) who gave it.
-->
<script lang="ts">
	import type { BadgeTone } from "#lib/components/ui/badge/index.ts";
	import { formatDateTime } from "#lib/i18n/index.ts";

	let {
		history,
	}: {
		history: {
			id: number;
			name: string;
			tone: BadgeTone;
			note: string | null;
			at: Temporal.Instant;
			by?: string;
		}[];
	} = $props();
</script>

<ol class="flex flex-col gap-3" data-order-progress>
	{#each history as given, i (given.id)}
		<li class="flex flex-col gap-1">
			<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
				<Badge variant={i === 0 ? given.tone : "neutral"}>{given.name}</Badge>
				<span class="text-xs text-muted-foreground tabular-nums">
					{formatDateTime(given.at)}{#if given.by !== undefined}{" · " +
							(given.by || m.automations_by_itself())}{/if}
				</span>
			</div>
			{#if given.note}<p class="text-sm whitespace-pre-line">{given.note}</p>{/if}
		</li>
	{/each}
</ol>
