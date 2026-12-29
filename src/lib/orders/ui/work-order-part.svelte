<!--
	@component
	What a module puts on an order's work order (`orders.workOrderParts`: the materials used, a unit's
	checklist), as a card on a page.
-->
<script lang="ts">
	import type { WorkOrderPart } from "../extensions.ts";

	let { part }: { part: WorkOrderPart } = $props();
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{part.heading}</Card.Title>
		{#if part.detail}
			<Card.Description>{part.detail}</Card.Description>
		{/if}
	</Card.Header>
	<Card.Content class="flex flex-col gap-4 text-sm">
		<ul class="flex flex-col divide-y">
			{#each part.lines as line, i (i)}
				<li class="flex justify-between gap-4 py-2">
					<span>
						{line.text}
						{#if line.remark}
							<span class="block whitespace-pre-line text-muted-foreground">{line.remark}</span>
						{/if}
					</span>
					{#if line.value}
						<span class="text-muted-foreground tabular-nums">{line.value}</span>
					{/if}
				</li>
			{/each}
		</ul>
		{#if part.closing}
			<p class="whitespace-pre-line">{part.closing}</p>
		{/if}
	</Card.Content>
</Card.Root>
