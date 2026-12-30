<!--
	@component
	Errors on the planner's pages for a phone (e.g. an unknown order), within their shell.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import ErrorView from "../../error-view.svelte";
</script>

<svelte:head>
	<title>{page.status === 404 ? m.common_error_not_found() : m.common_error_generic()}</title>
</svelte:head>

<ErrorView
	home={resolve("/(mobile)/(planner)/planner")}
	homeLabel={m.portal_planner_to_do()}
	size="lg"
/>
