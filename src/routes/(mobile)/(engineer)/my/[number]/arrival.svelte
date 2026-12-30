<script lang="ts">
	import { resolve } from "$app/paths";
	import ClipboardIcon from "@lucide/svelte/icons/clipboard";
	import HistoryIcon from "@lucide/svelte/icons/history";
	import NavigationIcon from "@lucide/svelte/icons/navigation";
	import PhoneIcon from "@lucide/svelte/icons/phone";

	import { formatDate } from "#lib/i18n/index.ts";

	import type { getMyOrder } from "../engineer.remote.ts";

	type Briefing = NonNullable<Awaited<ReturnType<typeof getMyOrder>>["arrival"]>;
	let { arrival, number }: { arrival: Briefing; number: string } = $props();
	const { place, contact, planning, findings } = $derived(arrival);
</script>

<div class="flex flex-col divide-y text-sm wrap-anywhere" data-arrival>
	{#if place}
		{const destination = $derived([place.name, place.detail].filter(Boolean).join(" · "))}
		{#if place.url}
			<a
				href={place.url}
				target="_blank"
				rel="noopener"
				class="flex min-h-12 items-center gap-2 py-2 text-primary"
			>
				<NavigationIcon class="size-4 shrink-0" />
				<span>{destination}</span>
			</a>
		{:else}
			<p class="py-2">{destination}</p>
		{/if}
	{/if}
	{#if contact.phone}
		<a href="tel:{contact.phone}" class="flex min-h-12 items-center gap-2 py-2 text-primary">
			<PhoneIcon class="size-4 shrink-0" />
			<span>{[contact.name, contact.phone].filter(Boolean).join(" · ")}</span>
		</a>
	{/if}
	{#if planning}
		<p class="flex items-center gap-2 py-2">
			<ClipboardIcon class="size-4 shrink-0" />
			<span>{m.portal_dispatch()} · {planning}</span>
		</p>
	{/if}
	{#each findings as finding, index (index)}
		<a
			href={resolve("/(mobile)/(engineer)/my/[number]/earlier/[earlier]", {
				number,
				earlier: finding.number,
			})}
			class="flex min-h-12 items-center gap-2 py-2 text-primary"
		>
			<HistoryIcon class="size-4 shrink-0" />
			<span class="flex flex-col">
				<span class="text-xs text-muted-foreground"
					>{m.portal_previous_rejection({
						date: formatDate(finding.completedAt),
						number: finding.number,
					})}</span
				>
				<span class="line-clamp-2">{finding.serial} · {finding.text}</span>
			</span>
		</a>
	{/each}
</div>
