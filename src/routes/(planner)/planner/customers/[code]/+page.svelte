<!-- A customer on the phone: call them, find the way, make an order and see their latest ones. -->
<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import MailIcon from "@lucide/svelte/icons/mail";
	import NavigationIcon from "@lucide/svelte/icons/navigation";
	import PhoneIcon from "@lucide/svelte/icons/phone";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { SiteCard } from "#lib/customers/components.ts";
	import { directionsTo } from "#lib/customers/index.ts";
	import { getCustomer } from "#lib/customers/remotes.ts";
	import { formatDate } from "#lib/i18n/index.ts";

	import OrderCards from "../../order-cards.svelte";
	import { getCustomerWork } from "../../planner.remote.ts";
	import type { PageProps } from "./$types";
	import NewOrder from "./new-order.svelte";

	let { params }: PageProps = $props();

	const [{ customer }, orders] = $derived(
		await Promise.all([getCustomer(params.code), getCustomerWork(params.code)]),
	);

	refreshOnActivity(() => getCustomer(params.code).refresh(), { types: ["customer"] });
	refreshOnActivity(() => getCustomerWork(params.code).refresh(), { types: ["order"] });
</script>

<svelte:head>
	<title>{customer.name}</title>
</svelte:head>

<div class="flex flex-col gap-3">
	<Button
		href={resolve("/(planner)/planner/customers")}
		variant="ghost"
		size="sm"
		class="-ml-2 self-start"
	>
		<ArrowLeftIcon data-icon="inline-start" />
		{m.customers_title()}
	</Button>
	<div class="flex flex-col gap-1">
		<span class="text-sm text-muted-foreground tabular-nums">{customer.code}</span>
		<h1 class="text-2xl font-semibold tracking-tight">{customer.name}</h1>
		<p class="text-muted-foreground">{customer.contactName}</p>
		{#if customer.manager}<p class="text-sm">
				{m.customers_manager()} · {customer.manager.name}
			</p>{/if}
	</div>
</div>

<NewOrder
	{customer}
	onmade={(number) => goto(resolve("/(planner)/planner/[number]", { number }))}
/>
<div class="grid grid-cols-2 gap-2">
	<Button href={`tel:${customer.phone}`} variant="outline" size="lg" class="h-12">
		<PhoneIcon data-icon="inline-start" />
		{m.portal_call()}
	</Button>
	<Button href={`mailto:${customer.email}`} variant="outline" size="lg" class="h-12">
		<MailIcon data-icon="inline-start" />
		{m.portal_email()}
	</Button>
</div>

<OrderCards
	title={m.portal_planner_orders()}
	{orders}
	when={(order) => (order.scheduledFor ? formatDate(order.scheduledFor) : m.portal_not_planned())}
/>

{#each customer.sites as site (site.id)}
	{@const directions = directionsTo(site)}
	<SiteCard {site} title={m.portal_site()}>
		{#snippet actions()}
			{#if directions}
				<Button
					href={directions}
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
		{/snippet}
	</SiteCard>
{/each}
