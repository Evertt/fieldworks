<!-- The tenant's customers, to call one or make an order for them. -->
<script lang="ts">
	import { resolve } from "$app/paths";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { getCustomers } from "#lib/customers/remotes.ts";
	import { formatNumber } from "#lib/i18n/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";

	/** The most customers shown at once: the search finds the others. */
	const MOST = 50;

	let mine = $state(false);
	refreshOnActivity(() => getCustomers().refresh(), { types: ["customer"] });
	let term = $state("");
	const customers = $derived(await getCustomers());
	const words = $derived(term.toLowerCase().split(/\s+/).filter(Boolean));
	const found = $derived(
		customers.filter(({ name, code, city, mine: owned }) => {
			if (mine && !owned) return false;
			const text = `${name} ${code} ${city}`.toLowerCase();
			return words.every((word) => text.includes(word));
		}),
	);
</script>

<svelte:head>
	<title>{m.customers_title()}</title>
</svelte:head>

<AppBar title={m.customers_title()} />
<Input
	type="search"
	bind:value={term}
	placeholder={m.portal_planner_customer_hint()}
	aria-label={m.portal_planner_customer_hint()}
/>
<Label class="flex min-h-10 items-center gap-2">
	<Checkbox bind:checked={mine} />{m.customers_mine()}
</Label>
{#if found.length}
	<ul class="divide-y overflow-hidden rounded-xl border bg-card">
		{#each found.slice(0, MOST) as customer (customer.id)}
			<li>
				<a
					href={resolve("/(mobile)/(planner)/planner/customers/[code]", { code: customer.code })}
					class="flex min-h-14 items-center gap-3 px-4 py-2 outline-none hover:bg-accent focus-visible:bg-accent"
				>
					<span class="flex min-w-0 flex-1 flex-col">
						<span class="truncate font-medium">{customer.name}</span>
						<span class="truncate text-sm text-muted-foreground">{customer.city}</span>
					</span>
					{#if customer.openOrders}
						<Badge variant="secondary" aria-label={m.customers_column_open_orders()}>
							{formatNumber(customer.openOrders)}
						</Badge>
					{/if}
					<ChevronRightIcon class="size-5 shrink-0 text-muted-foreground" />
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-muted-foreground">{m.portal_planner_no_customers()}</p>
{/if}
