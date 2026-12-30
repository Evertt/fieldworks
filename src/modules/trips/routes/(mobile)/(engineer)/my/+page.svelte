<script lang="ts">
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import AppBar from "#lib/shells/app-bar.svelte";
	import RouteCard from "#modules/trips/route-card.svelte";
	import { myTrips, offerHelp, withdrawOffer } from "#modules/trips/trips.remote.ts";
	const _props: { params: RouteParams<"/(mobile)/(engineer)/(modules)/trips/my"> } = $props();
	const trips = $derived(await myTrips());
	refreshOnActivity(() => myTrips().refresh(), { types: ["order", "trip", "trip_offer", "depot"] });
</script>

<svelte:head><title>{m.trips_title()}</title></svelte:head>
<AppBar title={m.trips_title()} />
{#each trips as info (info.id)}
	{const mine = $derived(info.crew[0])}
	<RouteCard {info} field>
		{#if mine?.accepted}<Badge>{m.trips_assigned()}</Badge>
		{:else if mine}
			{#if mine.stale}<p>{m.trips_stale()}</p>{/if}
			<ConfirmDialog
				form={withdrawOffer.for(String(mine.id))}
				title={m.trips_withdraw()}
				description={info.description}
				confirmLabel={m.trips_withdraw()}
				hidden={{ id: String(mine.id) }}
				done={m.trips_saved()}
			>
				{#snippet trigger(props)}<Button {...props} variant="outline" size="lg"
						>{m.trips_withdraw()}</Button
					>{/snippet}
			</ConfirmDialog>
		{:else}
			<ConfirmDialog
				form={offerHelp.for(String(info.id))}
				title={m.trips_offer()}
				description={info.description}
				confirmLabel={m.trips_offer()}
				hidden={{ id: String(info.id), window: info.window }}
				done={m.trips_saved()}
			>
				{#snippet trigger(props)}<Button {...props} size="lg">{m.trips_offer()}</Button>{/snippet}
			</ConfirmDialog>
		{/if}
	</RouteCard>
{:else}<p>{m.trips_empty()}</p>{/each}
