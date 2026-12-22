<script lang="ts">
	import type { RouteParams } from "$app/types";

	import DossiersPage from "#modules/transport/dossiers/dossiers-page.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(app)/(modules)/transport/dossiers"> } = $props();
</script>

<DossiersPage />
