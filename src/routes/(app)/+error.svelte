<!--
	@component
	Errors inside the app (e.g. an unknown order), shown within the sidebar and header. Having this
	boundary inside `(app)` also keeps hydration consistent when a page's query throws the error.
-->
<script lang="ts">
	import { page } from "$app/state";

	import ErrorView from "../error-view.svelte";
	import { dashboardHref } from "../office/office-nav.ts";
</script>

<svelte:head>
	<title>{page.status === 404 ? m.common_error_not_found() : m.common_error_generic()}</title>
</svelte:head>

<div class="flex flex-1 items-center justify-center p-6">
	<ErrorView home={dashboardHref} homeLabel={m.common_error_back_to_dashboard()} />
</div>
