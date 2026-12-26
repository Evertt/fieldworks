<!--
	@component
	Above an engineer's work: whether they show the office where they are. Asked once, in our own words
	before the phone asks in its own; from then on their place goes along whenever they open this
	page, or come back to it after a while. They can stop, and start again, here.
-->
<script lang="ts">
	import MapPinIcon from "@lucide/svelte/icons/map-pin";
	import { onMount } from "svelte";
	import { toast } from "svelte-sonner";

	import { ran } from "#lib/components/form/submitted.ts";
	import { formatTime } from "#lib/i18n/index.ts";

	import { getSharing, sharePosition } from "../../map.remote.ts";
	import { whereabouts } from "../../share/location.ts";

	const sharing = $derived(await getSharing());
	let busy = $state(false);

	/** How long a place is good for, when the engineer comes back to the page (ms). */
	const fresh = 10 * 60_000;
	let sentAt = 0;

	/** Sends where they are now, quietly: the page is theirs for their work, not for this. */
	async function send() {
		if (busy || document.hidden || !sharing.shares || Date.now() - sentAt < fresh) return;
		sentAt = Date.now();
		const place = await whereabouts();
		// They may have stopped while the phone was looking.
		if (!place || !sharing.shares) return;
		await sharePosition(place).catch(() => (sentAt = 0));
	}
	onMount(send);

	async function start() {
		busy = true;
		const place = await whereabouts();
		if (!place) toast.error(m.map_share_failed());
		else if (await ran(sharePosition(place))) sentAt = Date.now();
		busy = false;
	}

	async function stop() {
		busy = true;
		await ran(sharePosition(null));
		sentAt = 0;
		busy = false;
	}
</script>

<svelte:document onvisibilitychange={send} />

{#if sharing.shares !== null}
	<div class="flex items-center justify-between gap-3 text-sm text-muted-foreground" data-sharing>
		<span class="flex items-center gap-2">
			<MapPinIcon class="size-4 shrink-0" />
			{#if !sharing.shares}
				{m.map_share_off()}
			{:else if sharing.at}
				{m.map_share_on_at({ time: formatTime(sharing.at) })}
			{:else}
				{m.map_share_on()}
			{/if}
		</span>
		<Button variant="ghost" size="sm" disabled={busy} onclick={sharing.shares ? stop : start}>
			{sharing.shares ? m.map_share_stop() : m.map_share_start()}
		</Button>
	</div>
{:else}
	<Card.Root data-sharing>
		<Card.Header>
			<Card.Title>{m.map_share_title()}</Card.Title>
			<Card.Description>{m.map_share_description()}</Card.Description>
		</Card.Header>
		<Card.Footer class="flex gap-2">
			<Button size="lg" disabled={busy} onclick={start}>{m.map_share_start()}</Button>
			<Button size="lg" variant="outline" disabled={busy} onclick={stop}>
				{m.map_share_no()}
			</Button>
		</Card.Footer>
	</Card.Root>
{/if}
