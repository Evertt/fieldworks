<script lang="ts">
	import type { RouteParams } from "$app/types";

	import DriverPage from "#modules/transport/driver/driver-page.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(mobile)/(engineer)/(modules)/transport/driver"> } =
		$props();
</script>

<DriverPage />
