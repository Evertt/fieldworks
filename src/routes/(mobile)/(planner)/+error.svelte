<!--
	@component
	Errors on the planner's pages for a phone (e.g. an unknown order), within their shell.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import AppBar from "#lib/shells/app-bar.svelte";

	import ErrorView from "../../error-view.svelte";
	const title = $derived(
		page.status === 404 ? m.common_error_not_found() : m.common_error_generic(),
	);
	const back = $derived({
		href: resolve("/(mobile)/(planner)/planner"),
		label: m.portal_planner_to_do(),
	});
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<AppBar {title} {back} />
<ErrorView home={back.href} homeLabel={back.label} size="lg" />
