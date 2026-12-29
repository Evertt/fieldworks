<script lang="ts">
	import { page } from "$app/state";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import OlderLinks, { beforeIn } from "#lib/components/older-links.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import { label } from "#lib/i18n/index.ts";
	import Create from "#modules/trips/create.svelte";
	import RouteCard from "#modules/trips/route-card.svelte";
	import {
		acceptOffer,
		closeTrip,
		getTripChoices,
		getTripDepots,
		getTrips,
	} from "#modules/trips/trips.remote.ts";
	const _props: { params: RouteParams<"/(app)/(modules)/trips"> } = $props();
	const before = $derived(beforeIn(page.url));
	const [board, orders] = $derived(await Promise.all([getTrips({ before }), getTripChoices()]));
	refreshOnActivity(
		() =>
			Promise.all([
				getTrips({ before }).refresh(),
				getTripChoices().refresh(),
				getTripDepots().refresh(),
			]),
		{ types: ["order", "trip", "trip_offer", "engineer", "depot"] },
	);
</script>

<PageHeader title={m.trips_title()} description={m.trips_module()}>
	{#snippet actions()}<Create {orders} />{/snippet}
</PageHeader>
{#if !orders.length}<p>{m.trips_no_jobs()}</p>{/if}
<div class="grid items-start gap-4 xl:grid-cols-2">
	{#each board.trips as info (info.id)}
		<RouteCard {info}>
			{#each info.crew as worker (worker.id)}
				<div class="flex flex-wrap items-center justify-between gap-2 text-sm">
					<span>{worker.name} · {label("engineerSpecialty", worker.specialty)}</span>
					{#if worker.accepted}<Badge>{m.trips_assigned()}</Badge>
					{:else if worker.stale}<span>{m.trips_stale()}</span
						>{:else if info.state === "open" && worker.active}
						<ConfirmDialog
							form={acceptOffer.for(String(worker.id))}
							title={m.trips_accept_name({ name: worker.name })}
							description={m.trips_assign_help()}
							confirmLabel={m.trips_accept()}
							hidden={{ id: String(worker.id) }}
							done={m.trips_saved()}
						>
							{#snippet trigger(props)}<Button {...props} size="sm">{m.trips_accept()}</Button
								>{/snippet}
						</ConfirmDialog>
					{:else}<Badge variant="outline">{m.trips_offered()}</Badge>{/if}
				</div>
			{:else}<p class="text-sm text-muted-foreground">{m.trips_none()}</p>{/each}
			{#if info.state === "open" || info.state === "invalid"}
				<ConfirmDialog
					form={closeTrip.for(String(info.id))}
					title={m.trips_close()}
					description={m.trips_close_help()}
					confirmLabel={m.trips_close()}
					hidden={{ id: String(info.id) }}
					done={m.trips_saved()}
				>
					{#snippet trigger(props)}<Button {...props} variant="outline">{m.trips_close()}</Button
						>{/snippet}
				</ConfirmDialog>
			{/if}
		</RouteCard>
	{:else}<p>{m.trips_empty()}</p>{/each}
</div>
<OlderLinks older={board.older} />
