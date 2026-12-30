<script lang="ts">
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";

	import FormField from "#lib/components/form/form-field.svelte";

	import type { Journey, Origin, resolveJourney, RouteChoice } from "./journey.ts";

	let {
		journey,
		route,
		choice,
		choose,
		first,
		usualDepot,
		rememberDepot,
		returning,
	}: {
		journey: Journey;
		route: ReturnType<typeof resolveJourney>;
		choice: RouteChoice;
		choose: (value: RouteChoice) => void;
		first: boolean;
		usualDepot: number | null;
		rememberDepot: (id: number | null) => void;
		returning: boolean;
	} = $props();
	const id = $props.id();
	let expanded = $state(false);
	const origin = $derived(route.origin);
	const from = $derived(
		origin === "home"
			? m.orders_route_home()
			: origin === "other"
				? m.orders_route_other()
				: origin === "previous"
					? journey.previous?.name
					: route.from?.name,
	);
	const reason = $derived(
		route.source === "phone"
			? m.portal_snapshots_match()
			: route.source === "trip"
				? m.orders_route_trip()
				: route.source === "usual"
					? m.orders_route_usual()
					: route.source === "previous"
						? m.orders_route_previous()
						: null,
	);
	const multiple = $derived(journey.sites.length > 1);
	const hint = $derived(
		journey.ambiguous
			? m.orders_route_unconfirmed()
			: !route.destination && multiple
				? m.orders_route_ambiguous()
				: route.destination && !route.destination.pinned
					? m.orders_route_missing_pin({ name: route.destination.name })
					: null,
	);

	function start(value: string) {
		const origin: Origin | undefined =
			value === "previous" || value === "home" || value === "other"
				? value
				: Number(value) || undefined;
		choose({ ...choice, origin });
	}
</script>

{#snippet depots()}
	{#each journey.depots as depot (depot.id)}
		<NativeSelect.Option value={String(depot.id)}
			>{depot.name} · {depot.address}</NativeSelect.Option
		>
	{/each}
{/snippet}

<div class="min-w-0 text-sm">
	<Button
		type="button"
		variant="ghost"
		aria-expanded={expanded}
		onclick={() => (expanded = !expanded)}
		class="h-auto min-h-11 w-full justify-between px-0 text-left whitespace-normal text-primary"
	>
		<span class="min-w-0 wrap-anywhere">
			{from ? m.orders_route_from({ name: from }) : m.orders_route_choose()}
			{#if reason}
				· {reason}{/if}
			{#if multiple && route.destination}
				→ {route.destination.name}{/if}
			{#if hint}<span class="block text-muted-foreground">{hint}</span>{/if}
		</span>
		<ChevronDownIcon class={expanded ? "rotate-180" : ""} />
	</Button>
	{#if expanded}
		<Field.FieldGroup class="min-w-0 gap-3 pt-2">
			<FormField label={m.orders_route_origin()} issues={undefined}>
				{#snippet children({ id })}
					<NativeSelect.Root {id} class="w-full" bind:value={() => String(origin ?? ""), start}>
						<NativeSelect.Option value=""
							>{route.source ||
							journey.trip?.startDepotId ||
							journey.previous?.likely ||
							(first && usualDepot)
								? m.orders_route_default()
								: m.orders_route_choose()}</NativeSelect.Option
						>
						{@render depots()}
						{#if journey.previous}
							<NativeSelect.Option value="previous"
								>{journey.previous.name} · {journey.previous.site.name}</NativeSelect.Option
							>
						{/if}
						<NativeSelect.Option value="home">{m.orders_route_home()}</NativeSelect.Option>
						<NativeSelect.Option value="other">{m.orders_route_other()}</NativeSelect.Option>
					</NativeSelect.Root>
				{/snippet}
			</FormField>
			{#if first && typeof origin === "number" && !journey.trip && !journey.previous}
				<Field.Field orientation="horizontal">
					<Checkbox
						id="{id}-depot"
						checked={usualDepot === origin}
						onCheckedChange={(on) =>
							rememberDepot(on && typeof origin === "number" ? origin : null)}
					/>
					<Field.FieldLabel for="{id}-depot">{m.orders_route_remember()}</Field.FieldLabel>
				</Field.Field>
			{/if}
			{#if multiple}
				<FormField label={m.orders_route_destination()} issues={undefined}>
					{#snippet children({ id })}
						<NativeSelect.Root
							{id}
							class="w-full"
							bind:value={
								() => String(route.destination?.id ?? ""),
								(value) => choose({ ...choice, siteId: Number(value) || undefined })
							}
						>
							<NativeSelect.Option value="">{m.orders_route_default()}</NativeSelect.Option>
							{#each journey.sites as site (site.id)}
								<NativeSelect.Option value={String(site.id)}
									>{site.name} · {site.address}</NativeSelect.Option
								>
							{/each}
						</NativeSelect.Root>
					{/snippet}
				</FormField>
			{:else if route.destination}
				<Field.FieldDescription
					>{route.destination.name} · {route.destination.address}</Field.FieldDescription
				>
			{/if}
			{#if returning && journey.depots.length}
				<FormField label={m.orders_route_end()} issues={undefined}>
					{#snippet children({ id })}
						<NativeSelect.Root
							{id}
							class="w-full"
							bind:value={
								() => String(choice.returnTo ?? route.end?.id ?? ""),
								(value) =>
									choose({
										...choice,
										returnTo: value === "other" ? "other" : Number(value) || undefined,
									})
							}
						>
							<NativeSelect.Option value="">{m.orders_route_default()}</NativeSelect.Option>
							{@render depots()}
							<NativeSelect.Option value="other">{m.orders_route_other()}</NativeSelect.Option>
						</NativeSelect.Root>
					{/snippet}
				</FormField>
			{/if}
		</Field.FieldGroup>
	{/if}
</div>
