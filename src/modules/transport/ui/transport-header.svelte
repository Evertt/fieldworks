<!--
	@component
	The transport pages' header: the page's title and description (with actions on the right), and
	the views of the module below it (Overview, Order intake, Planning, Warehouse, Dossiers), the
	current one marked.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import type { Snippet } from "svelte";

	import PageHeader from "#lib/components/page-header.svelte";
	import SegmentedNav from "#lib/components/segmented-nav.svelte";

	let {
		current,
		title,
		description,
		actions,
	}: {
		current: "overview" | "intake" | "planning" | "warehouse" | "dossiers";
		title: string;
		description: string;
		actions?: Snippet;
	} = $props();

	const items = $derived([
		{
			label: m.transport_nav_overview(),
			href: resolve("/(app)/(modules)/transport"),
			current: current === "overview",
		},
		{
			label: m.transport_nav_intake(),
			href: resolve("/(app)/(modules)/transport/intake"),
			current: current === "intake",
		},
		{
			label: m.transport_nav_planning(),
			href: resolve("/(app)/(modules)/transport/planning"),
			current: current === "planning",
		},
		{
			label: m.transport_nav_warehouse(),
			href: resolve("/(app)/(modules)/transport/warehouse"),
			current: current === "warehouse",
		},
		{
			label: m.transport_nav_dossiers(),
			href: resolve("/(app)/(modules)/transport/dossiers"),
			current: current === "dossiers",
		},
	]);
</script>

<div class="flex flex-col gap-4">
	<PageHeader {title} {description} {actions} />
	<SegmentedNav label={m.transport_nav_label()} {items} class="self-start" />
</div>
