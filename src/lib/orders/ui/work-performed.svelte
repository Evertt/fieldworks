<script lang="ts">
	let { text }: { text: string | null } = $props();
</script>

{#if text}
	<section class="flex flex-col gap-1" data-work-performed>
		<h2 class="text-sm font-semibold">{m.orders_work_performed()}</h2>
		<p class="wrap-anywhere whitespace-pre-wrap">{text}</p>
	</section>
{/if}
