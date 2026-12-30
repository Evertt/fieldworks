<!-- A customer on the phone: call them, find the way, make an order and see their latest ones. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import PlusIcon from "@lucide/svelte/icons/plus";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { SiteCard } from "#lib/customers/components.ts";
	import { getCustomer } from "#lib/customers/remotes.ts";
	import { formatDate } from "#lib/i18n/index.ts";
	import ContactButtons from "#lib/shells/contact-buttons.svelte";

	import PhoneHeading from "../../../../../phone-heading.svelte";
	import OrderCards from "../../order-cards.svelte";
	import { getCustomerWork } from "../../planner.remote.ts";
	import type { PageProps } from "./$types";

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

<PhoneHeading
	back={{ href: resolve("/(mobile)/(planner)/planner/customers"), label: m.customers_title() }}
	above={customer.code}
	title={customer.name}
>
	<p class="text-muted-foreground">{customer.contactName}</p>
	{#if customer.manager}<p class="text-sm">
			{m.customers_manager()} · {customer.manager.name}
		</p>{/if}
</PhoneHeading>
<Button
	href={resolve("/(app)/customers/[code]", { code: customer.code })}
	variant="outline"
	size="lg"
	class="h-12"
>
	{m.portal_planner_full_customer()}
</Button>

<Button
	href="{resolve('/(mobile)/(planner)/planner/new')}?customer={encodeURIComponent(customer.code)}"
	size="lg"
	class="h-12 text-base"
>
	<PlusIcon data-icon="inline-start" />
	{m.orders_new()}
</Button>
<ContactButtons phone={customer.phone} email={customer.email} />

<OrderCards
	title={m.portal_planner_orders()}
	{orders}
	when={(order) => (order.scheduledFor ? formatDate(order.scheduledFor) : m.portal_not_planned())}
/>

{#each customer.sites as site (site.id)}
	<SiteCard {site} title={m.portal_site()} directions />
{/each}
