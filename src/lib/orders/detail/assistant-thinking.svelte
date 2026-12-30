<!--
	@component
	In the place of what the assistant answers, while it's thinking (an `ErrorBoundary`'s `pending`):
	the model takes a few seconds, for which the order's page doesn't wait.
-->
<script lang="ts">
	import SparklesIcon from "@lucide/svelte/icons/sparkles";

	let { title }: { title: string } = $props();
</script>

<div
	class="flex flex-col gap-2 rounded-lg border border-info/30 bg-info/5 p-4 text-sm"
	role="status"
	data-assistant-thinking
>
	<p class="flex items-center gap-2 font-semibold">
		<SparklesIcon class="size-4 animate-pulse text-info" aria-hidden="true" />
		{title}
	</p>
	<p class="text-muted-foreground">{m.orders_assistant_thinking()}</p>
</div>
