<script lang="ts">
	import type { RouteParams } from "$app/types";

	import PlanningPage from "#modules/transport/planning/planning-page.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(app)/(modules)/transport/planning"> } = $props();
</script>

<PlanningPage />
