<!--
	The app's own page, for someone without an organization (docs/agents/mobile.md): it says where to
	go, and lets them sign out.
-->
<script lang="ts">
	import MonitorIcon from "@lucide/svelte/icons/monitor";

	import PublicShell from "#lib/shells/public-shell.svelte";
	import SignOutButton from "#lib/shells/sign-out-button.svelte";
	import { getViewAs } from "#routes/demo.remote.ts";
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
