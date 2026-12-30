<!--
	@component
	Errors in the engineer portal (e.g. an order that isn't theirs), within its shell.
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
		href: resolve("/(mobile)/(engineer)/my"),
		label: m.common_error_back_to_my_work(),
	});
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<AppBar {title} {back} />
<ErrorView home={back.href} homeLabel={back.label} size="lg" />
