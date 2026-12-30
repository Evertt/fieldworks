<script lang="ts">
	import type { LayoutProps } from "./$types";
	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<!-- The page runs under the notch and the home indicator; the bars keep clear of them. -->
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
</svelte:head>

{@render children()}
