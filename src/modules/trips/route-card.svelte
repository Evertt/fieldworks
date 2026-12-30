<script lang="ts">
	import { resolve } from "$app/paths";
	import NavigationIcon from "@lucide/svelte/icons/navigation";
	import type { Snippet } from "svelte";

	import { formatDateTime, formatNumber, label } from "#lib/i18n/index.ts";

	import type { myTrips } from "./trips.remote.ts";
	let {
		info,
		field = false,
		children,
	}: {
		info: Awaited<ReturnType<typeof myTrips>>[number];
		field?: boolean;
		children: Snippet;
	} = $props();
	const states = {
		open: m.trips_open,
		full: m.trips_full,
		done: m.trips_done,
		started: m.trips_started,
		invalid: m.trips_invalid,
		closed: m.trips_closed,
	};
</script>

<Card.Root data-trip={info.id} class="min-w-0">
	<Card.Header>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<Badge variant={info.state === "open" ? "default" : "secondary"}>{states[info.state]()}</Badge
			>
			<span class="text-sm text-muted-foreground"
				>{m.trips_places({
					count: formatNumber(info.count),
					required: formatNumber(info.required),
					stops: formatNumber(info.stopCount),
				})}</span
			>
		</div>
		<Card.Title class="text-lg break-words">{info.description}</Card.Title>
		<Card.Description>
			{#if info.start}{formatDateTime(info.start)} {info.startPlace ?? ""}{/if}
			{#if info.end}<br />→ {formatDateTime(info.end)} {info.endPlace ?? ""}{/if}
		</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-3">
		{#if field && info.next?.url}
			<Button
				href={info.next.url}
				target="_blank"
				rel="noopener"
				variant="outline"
				size="lg"
				class="h-auto whitespace-normal"
				><NavigationIcon />{m.portal_navigate_next({ name: info.next.name })}</Button
			>
		{/if}
		{#each info.stops as stop (stop.number)}
			<a
				class="flex items-center gap-3 border-b pb-3 text-sm hover:underline"
				href={field
					? resolve("/(mobile)/(engineer)/my/[number]", { number: stop.number })
					: resolve("/(app)/orders/[number]", { number: stop.number })}
			>
				<Badge variant="outline">{formatNumber(stop.position)}</Badge>
				<span class="min-w-0"
					><span class="font-medium">{stop.name} · {stop.number}</span><br /><span
						class="text-muted-foreground"
						>{stop.place ?? ""} · {label("orderStatus", stop.status)}</span
					></span
				>
			</a>
		{/each}
		{@render children()}
	</Card.Content>
</Card.Root>
