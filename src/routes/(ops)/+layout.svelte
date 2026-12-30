<!--
	@component
	The developers' pages (`/ops/…`, `forDevelopers`): no tenant's shell, as a developer isn't
	necessarily a member of the organization whose report or deleted records they see. A plain
	header, with the links between the pages, and a wide column.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import BugIcon from "@lucide/svelte/icons/bug";

	import { brand } from "#lib/brand.ts";
	import SegmentedNav from "#lib/components/segmented-nav.svelte";
	import AppearanceSwitchers from "#lib/shells/appearance-switchers.svelte";
	import BrandMark from "#lib/shells/brand-mark.svelte";

	import type { LayoutProps } from "./$types";

	let { children }: LayoutProps = $props();

	const items = $derived(
		[
			{ label: m.bugs_list_title(), href: resolve("/(ops)/ops/bug-reports") },
			{ label: m.settings_organizations_title(), href: resolve("/(ops)/ops/organizations") },
			{ label: m.settings_deleted_title(), href: resolve("/(ops)/ops/deleted") },
		].map((item) => ({ ...item, current: page.url.pathname.startsWith(item.href) })),
	);
</script>

<div class="flex min-h-svh flex-col bg-background">
	<!-- On a phone the links get a row of their own. -->
	<header class="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
		<a href={resolve("/(ops)/ops/bug-reports")} class="flex items-center gap-2 font-medium">
			<BrandMark icon={BugIcon} />
			{brand.name}
		</a>
		<SegmentedNav label={m.settings_deleted_support_nav()} {items} class="max-sm:order-last" />
		<div class="ml-auto flex items-center gap-1">
			<AppearanceSwitchers />
		</div>
	</header>
	<main class="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-6">
		{@render children()}
	</main>
</div>
