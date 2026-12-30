<!--
	The customer's quotations: those that await an answer in full, then the earlier ones in brief, a
	page at a time (`?before=`). Mailed links name an offer after the hash (`#offer-12`), which only
	the browser knows: they go on to the offer's own page.
-->
<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";
	import { onMount } from "svelte";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import OlderLinks, { beforeIn } from "#lib/components/older-links.svelte";
	import { formatCents, formatDate, formatNumber } from "#lib/i18n/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";
	import { stateNames } from "#modules/quotations/display.ts";
	import PortalSheet from "#modules/quotations/portal-sheet.svelte";
	import { getEarlierQuotations, getMyQuotations } from "#modules/quotations/quotations.remote.ts";
	const _props: { params: RouteParams<"/(mobile)/(customer)/(modules)/quotations/portal"> } =
		$props();

	const offerPage = (id: number | string) =>
		resolve("/(mobile)/(customer)/(modules)/quotations/portal/[id]", { id: String(id) });
	onMount(() => {
		const mailed = /^#offer-(\d+)$/.exec(location.hash)?.[1];
		if (mailed) void goto(offerPage(mailed), { replace: true });
	});

	const before = $derived(beforeIn(page.url));
	// Those that await an answer are on the first page only.
	const [open, earlier] = $derived(
		await Promise.all([before ? [] : getMyQuotations(), getEarlierQuotations({ before })]),
	);
	refreshOnActivity(
		() =>
			Promise.all([
				before ? undefined : getMyQuotations().refresh(),
				getEarlierQuotations({ before }).refresh(),
			]),
		{ types: ["quotation"] },
	);
</script>

<AppBar
	title={m.quotations_title()}
	back={{ href: resolve("/(mobile)/(customer)/portal/more"), label: m.client_tab_more() }}
/>
<p class="text-sm text-muted-foreground print:hidden">{m.quotations_client()}</p>
{#each open as offer (offer.id)}
	<PortalSheet {offer} />
{/each}
{#if earlier.offers.length}
	<section class="flex flex-col gap-3 print:hidden">
		<h2 class="font-semibold">{m.quotations_earlier()}</h2>
		<ul class="divide-y overflow-hidden rounded-xl border bg-card" data-earlier-offers>
			{#each earlier.offers as offer (offer.id)}
				<li>
					<a
						href={offerPage(offer.id)}
						class="flex items-start justify-between gap-3 p-4 outline-none hover:bg-muted focus-visible:bg-muted"
					>
						<span class="min-w-0">
							<span class="block font-medium wrap-anywhere">{offer.title}</span>
							<span class="block text-sm text-muted-foreground">
								{offer.number} · {m.quotations_revision({ n: formatNumber(offer.version) })} ·
								{formatDate(offer.expires)}
							</span>
						</span>
						<span class="flex shrink-0 flex-col items-end gap-1">
							<Badge variant={offer.state === "accepted" ? "success" : "secondary"}
								>{stateNames[offer.state]()}</Badge
							>
							<span class="text-sm tabular-nums">{formatCents(offer.total)}</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{:else if !open.length}
	<p>{m.quotations_empty()}</p>
{/if}
<OlderLinks older={earlier.older} />
