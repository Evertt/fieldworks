<!--
	@component
	The driver's app (Figuur 6), in the engineer portal: today's trips with their stops in order
	(loading and unloading, times, pallets), navigation to the next stop, "Aangekomen", and the proof
	of delivery at an unload stop: the receiver's name and signature.
-->
<script lang="ts">
	import CheckIcon from "@lucide/svelte/icons/check";
	import CircleDotIcon from "@lucide/svelte/icons/circle-dot";
	import { toast } from "svelte-sonner";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import SignaturePad from "#lib/components/form/signature-pad.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { formatTime } from "#lib/i18n/format.ts";
	import { tripStatusDisplay } from "#modules/transport/display.ts";
	import { transportLabels } from "#modules/transport/labels.ts";

	import { arriveAtStop, getMyTrips, signProofOfDelivery } from "./driver.remote.ts";

	const trips = $derived(await getMyTrips());
	refreshOnActivity(() => getMyTrips().refresh(), { types: ["transport_trip"] });

	let signing = $state<number | null>(null);
	let receiver = $state("");
	let signature = $state("");

	/** Opens the proof of delivery at a stop, empty: another stop's signature isn't this one's. */
	function startSigning(stopId: number) {
		signing = stopId;
		receiver = "";
		signature = "";
	}

	async function arrive(stopId: number) {
		if (await ran(arriveAtStop(stopId))) {
			toast.success(m.transport_driver_arrived_done());
			await getMyTrips().refresh();
		}
	}

	async function sign(stopId: number) {
		if (!signature || !receiver.trim()) return;
		const ok = await ran(signProofOfDelivery({ stopId, name: receiver, signature }));
		if (ok) {
			toast.success(m.transport_driver_pod_done());
			// A receipt can arrive after the next recipient has started signing.
			if (signing === stopId) {
				signing = null;
				receiver = "";
				signature = "";
			}
			await getMyTrips().refresh();
		}
	}

	const mapsUrl = (address: string) =>
		`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
</script>

<div class="mx-auto flex w-full max-w-md flex-col gap-4">
	<p class="text-sm text-muted-foreground">{m.transport_driver_description()}</p>

	{#each trips as trip (trip.id)}
		{const next = $derived(
			trip.stops.find((stop) => (stop.kind === "unload" ? !stop.podAt : !stop.arrivedAt)),
		)}
		<Card.Root data-driver-trip={trip.number}>
			<Card.Header>
				<Card.Title class="font-mono">{trip.number}</Card.Title>
				<Card.Description>{trip.customer} · {trip.vehicle ?? "—"}</Card.Description>
				<Card.Action><EnumBadge display={tripStatusDisplay} value={trip.status} /></Card.Action>
			</Card.Header>
			<Card.Content class="flex flex-col gap-3">
				<ol class="flex flex-col gap-3">
					{#each trip.stops as stop (stop.id)}
						{const done = $derived(stop.kind === "unload" ? !!stop.podAt : !!stop.arrivedAt)}
						<li class="flex gap-2 text-sm">
							{#if done}
								<CheckIcon class="mt-0.5 size-4 shrink-0 text-success" />
							{:else}
								<CircleDotIcon
									class="mt-0.5 size-4 shrink-0 {stop === next
										? 'text-warning'
										: 'text-muted-foreground'}"
								/>
							{/if}
							<div class="flex flex-col">
								<span class="font-medium">{stop.name}</span>
								<span class="text-xs text-muted-foreground">
									{stop.address ?? ""} · {formatTime(stop.plannedAt)} ·
									{m.transport_driver_stop_pallets({
										count: String(stop.pallets),
										kind: transportLabels.label("stopKind", stop.kind).toLowerCase(),
									})}
								</span>
							</div>
						</li>
					{/each}
				</ol>
				{#if next}
					{#if next.address}
						<a
							href={mapsUrl(next.address)}
							target="_blank"
							rel="noreferrer"
							class="text-center text-sm font-medium text-primary underline underline-offset-4"
						>
							{m.transport_driver_navigate({ stop: next.name })}
						</a>
					{/if}
					<Button
						variant="outline"
						onclick={() => arrive(next.id)}
						disabled={!!next.arrivedAt}
						data-arrive
					>
						{m.transport_driver_arrived()}
					</Button>
					{#if next.kind === "unload"}
						{#if signing === next.id}
							<div class="flex flex-col gap-2 rounded-md border p-3">
								<Label for="receiver">{m.transport_driver_receiver()}</Label>
								<Input id="receiver" bind:value={receiver} autocomplete="name" />
								<SignaturePad bind:value={signature} label={m.transport_driver_signature()} />
								<Button
									onclick={() => sign(next.id)}
									disabled={!signature || !receiver.trim()}
									data-sign
								>
									{m.transport_driver_confirm_pod()}
								</Button>
							</div>
						{:else}
							<Button onclick={() => startSigning(next.id)} data-start-pod>
								{m.transport_driver_start_pod()}
							</Button>
						{/if}
					{/if}
				{:else}
					<p class="text-sm text-success">{m.transport_driver_trip_done()}</p>
				{/if}
			</Card.Content>
		</Card.Root>
	{:else}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Title>{m.transport_driver_no_trips()}</Empty.Title>
			</Empty.Header>
		</Empty.Root>
	{/each}
</div>
