<!--
	The app's own page, for an office member: the app has the portals only (docs/agents/mobile.md). It
	says where the office is, and lets them sign out, or in the SHLTR demo view it as another role.
-->
<script lang="ts">
	import MonitorIcon from "@lucide/svelte/icons/monitor";

	import { getViewAs } from "#routes/demo.remote.ts";
	import PublicShell from "#routes/public-shell.svelte";
	import SignOutButton from "#routes/sign-out-button.svelte";
	import ViewAs from "#routes/view-as.svelte";

	const viewAs = $derived(await getViewAs());
</script>

<svelte:head>
	<title>{m.auth_app_office_title()}</title>
</svelte:head>

<PublicShell>
	<Empty.Root class="border bg-card">
		<Empty.Header>
			<Empty.Media variant="icon"><MonitorIcon /></Empty.Media>
			<Empty.Title>{m.auth_app_office_title()}</Empty.Title>
			<Empty.Description>{m.auth_app_office_description()}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
	<ul class="divide-y overflow-hidden rounded-xl border bg-card">
		{#if viewAs}
			<li class="flex min-h-14 items-center justify-between gap-3 py-1.5 pr-2 pl-4">
				<span class="text-[0.9375rem] font-medium">{m.auth_view_as()}</span>
				<ViewAs current={viewAs.current} />
			</li>
		{/if}
		<li><SignOutButton /></li>
	</ul>
</PublicShell>
