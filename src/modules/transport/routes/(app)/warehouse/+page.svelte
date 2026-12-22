<script lang="ts">
	import type { RouteParams } from "$app/types";

	import WarehousePage from "#modules/transport/warehouse/warehouse-page.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(app)/(modules)/transport/warehouse"> } = $props();
</script>

<WarehousePage />
