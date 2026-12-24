<!--
	@component
	A supplier's email address or phone number, to write or call.
-->
<script lang="ts">
	let { scheme, value }: { scheme: "mailto" | "tel"; value: string | null } = $props();
</script>

{#if value}<a class="hover:underline" href="{scheme}:{value}">{value}</a>{:else}—{/if}
