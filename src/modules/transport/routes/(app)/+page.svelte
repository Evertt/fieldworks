<script lang="ts">
	import type { RouteParams } from "$app/types";

	import OverviewPage from "#modules/transport/overview/overview-page.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(app)/(modules)/transport"> } = $props();
</script>

<OverviewPage />
