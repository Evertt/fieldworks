<script lang="ts">
	import type { RouteParams } from "$app/types";

	import AppBar from "#lib/shells/app-bar.svelte";
	import DriverPage from "#modules/transport/driver/driver-page.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(mobile)/(engineer)/(modules)/transport/driver"> } =
		$props();
</script>

<svelte:head>
	<title>{m.transport_driver_title()}</title>
</svelte:head>

<AppBar title={m.transport_driver_title()} />
<DriverPage />
