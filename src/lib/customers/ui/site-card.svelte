<!--
	@component
	The site where an order's work is, for the order's page and the phone pages: its name, what to
	know before going there (`SiteDetails`), and on a phone the way there (`directions`). `title` names
	it, e.g. "Site".
-->
<script lang="ts">
	import NavigationIcon from "@lucide/svelte/icons/navigation";
	import type { ComponentProps } from "svelte";

	import type { SitePriority } from "#lib/models.ts";

	import { directionsTo } from "../directions.ts";
	import SiteDetails from "./site-details.svelte";

	let {
		site,
		title,
		directions = false,
	}: {
		site: ComponentProps<typeof SiteDetails>["site"] &
			Parameters<typeof directionsTo>[0] & { name: string; priority: SitePriority };
		title: string;
		/** Whether to offer the way there, which a phone opens in its maps app. */
		directions?: boolean;
	} = $props();

	const wayThere = $derived(directions ? directionsTo(site) : null);
</script>

<Card.Root data-site>
	<Card.Header>
		<Card.Title>{title}</Card.Title>
		<Card.Description>{site.name}</Card.Description>
		{#if site.priority === "high"}
			<Card.Action>
				<Badge variant="destructive">{m.customers_site_high_priority()}</Badge>
			</Card.Action>
		{/if}
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		<SiteDetails {site} />
		{#if wayThere}
			<Button
				href={wayThere}
				target="_blank"
				rel="noopener"
				variant="outline"
				size="lg"
				class="h-12"
			>
				<NavigationIcon data-icon="inline-start" />
				{m.portal_navigate()}
			</Button>
		{/if}
	</Card.Content>
</Card.Root>
