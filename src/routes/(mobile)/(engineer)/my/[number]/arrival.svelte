<script lang="ts">
	import { resolve } from "$app/paths";
	import ClipboardIcon from "@lucide/svelte/icons/clipboard";
	import HistoryIcon from "@lucide/svelte/icons/history";
	import NavigationIcon from "@lucide/svelte/icons/navigation";
	import PhoneIcon from "@lucide/svelte/icons/phone";

	import { ran } from "#lib/components/form/submitted.ts";
	import { formatDate } from "#lib/i18n/index.ts";

	import { type getMyOrder, prioritizeFindings } from "../engineer.remote.ts";

	type Briefing = NonNullable<Awaited<ReturnType<typeof getMyOrder>>["arrival"]>;
	let { arrival, number }: { arrival: Briefing; number: string } = $props();
	const { place, contact, planning } = $derived(arrival);
	let pending = $state(false);
	let selection = $state.raw<{
		source: Briefing;
		findings: Awaited<ReturnType<typeof prioritizeFindings>>;
	}>();
	const offered = $derived(selection?.source === arrival ? selection.findings : undefined);
	const visible = $derived(
		offered ?? (arrival.finding ? [arrival.finding, ...(arrival.others ?? [])] : []),
	);

	async function prioritize() {
		if (pending) return;
		const source = arrival;
		pending = true;
		await ran(async () => {
			const findings = await prioritizeFindings(number);
			if (source === arrival) selection = { source, findings };
		});
		pending = false;
	}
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
	{#each visible as finding, index (index)}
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
	{#if arrival.canRank && offered === undefined}
		<Button type="button" class="min-h-12" variant="ghost" disabled={pending} onclick={prioritize}>
			{#if pending}<Spinner data-icon="inline-start" />{/if}
			{m.portal_rank_findings()}
		</Button>
	{:else if offered}
		<Button type="button" class="min-h-12" variant="ghost" onclick={() => (selection = undefined)}>
			{m.portal_rank_restore()}
		</Button>
	{:else if offered === null}
		<p role="status" class="text-muted-foreground">{m.portal_rank_unchanged()}</p>
	{/if}
</div>
