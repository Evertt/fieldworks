<!--
	@component
	The map itself: a pin per place with visits (with how many, where there are more), and the engineers
	where they last were. The pins are the page's own buttons, laid over the background, so they work
	without it too (`style` is null, or it can't be drawn or fetched). Choosing one tells
	`onselect`; the chosen one is brought into view.

	With `aim` it asks where something is: the pins make way for a cross in the middle, the map moves
	under it, and `onaim` hears where it is.
-->
<script lang="ts">
	import { untrack } from "svelte";

	import { formatNumber } from "#lib/i18n/index.ts";
	import type { BadgeDisplay } from "#lib/i18n/labels.ts";
	import { useTheme } from "#lib/themes/context.ts";
	import { cn } from "#lib/utils.ts";

	import { boundsOf, initials, type Place } from "../place.ts";
	import type { Background } from "./library.ts";

	type Tone = BadgeDisplay["tone"];

	let {
		pins,
		people,
		style,
		selected,
		aim,
		onselect,
		onaim,
		class: className,
	}: {
		pins: { key: string; place: Place; label: string; count: number; tone: Tone }[];
		people: { key: string; place: Place; name: string; label: string }[];
		/** The background's address, with `{theme}` for the light or dark one. */
		style: string | null;
		/** The chosen pin's or person's key. */
		selected: string | null;
		/** Where to start looking for a place to give, `null` for anywhere. */
		aim?: { near: Place | null };
		onselect: (key: string) => void;
		onaim: (place: Place) => void;
		class?: string;
	} = $props();

	/** A pin's colour, as the badge of its visit's status has it. */
	const colors: Partial<Record<Tone, string>> = {
		info: "text-info",
		warning: "text-warning",
		success: "text-success",
		danger: "text-destructive",
	};

	const theme = useTheme();
	const background = $derived(style?.replace("{theme}", theme.dark ? "dark" : "positron") ?? null);

	let map = $state.raw<Background>();
	let failed = $state(false);
	/** Goes up as the map moves, which puts the pins in their new places. */
	let moves = $state(0);

	/** The effects below move the map too, and mustn't start over from it. */
	const moved = () => untrack(() => moves++);

	/** Opens the map in its element. The library comes in its own chunk, in the browser only. */
	function open(element: HTMLElement) {
		let closed = false;
		let opened: Background | undefined;
		(async () => {
			try {
				const { openMap } = await import("./library.ts");
				if (closed) return;
				opened = openMap(element, background, {
					title: m.map_title(),
					zoomIn: m.map_zoom_in(),
					zoomOut: m.map_zoom_out(),
				});
				shown = background;
				opened.on("move", moved);
				opened.on("moveend", tell);
				opened.on("resize", moved);
				// A piece of background that doesn't come leaves a gap; the pins stay.
				opened.on("error", ({ error }) => console.warn("map:", error.message));
				map = opened;
			} catch (error) {
				// No WebGL, for one: the list beside the map says the same.
				console.warn("map:", error);
				failed = true;
			}
		})();
		return () => {
			closed = true;
			opened?.remove();
		};
	}

	/** The background the map has now. */
	let shown: string | null = null;
	$effect(() => {
		if (!map || shown === background || !background) return;
		shown = background;
		map.setStyle(background);
	});

	function tell() {
		if (!map || !aim) return;
		const { lat, lng } = map.getCenter();
		onaim({ latitude: lat, longitude: lng });
	}

	/** Where things are, as text: the map goes back over them when that changes, not at each refresh. */
	const places = $derived(
		[...pins, ...people].map(({ place }) => `${place.latitude},${place.longitude}`).join(" "),
	);
	const bounds = $derived(
		boundsOf(
			places
				.split(" ")
				.filter(Boolean)
				.map((text) => text.split(",").map(Number))
				.map(([latitude, longitude]) => ({ latitude, longitude })),
		),
	);
	const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

	// Everything in view, at first and whenever what's on the map changes.
	$effect(() => {
		if (!map || aim || !bounds) return;
		map.fitBounds(bounds, { padding: 56, maxZoom: 13, animate: false });
	});

	$effect(() => {
		if (!map || !aim) return;
		if (aim.near) map.jumpTo({ center: [aim.near.longitude, aim.near.latitude], zoom: 13 });
		tell();
	});

	const chosen = $derived([...pins, ...people].find((one) => one.key === selected)?.place);
	$effect(() => {
		if (!map || !chosen) return;
		const at: [number, number] = [chosen.longitude, chosen.latitude];
		if (!map.getBounds().contains(at)) map.easeTo({ center: at, animate: !still() });
	});

	/** Where on the screen a place is. */
	function at({ latitude, longitude }: Place) {
		void moves;
		const { x, y } = map!.project([longitude, latitude]);
		return `translate(${x}px, ${y}px)`;
	}
</script>

<div
	class={cn("relative isolate overflow-hidden rounded-lg border bg-muted", className)}
	data-dark={theme.dark || undefined}
	data-map={map ? "ready" : failed ? "failed" : "loading"}
>
	<!-- Not placed absolutely: the library sets its position itself. -->
	<div class="size-full" {@attach open}></div>
	{#if failed}
		<p class="absolute inset-0 grid place-items-center p-6 text-center text-sm">
			{m.map_unavailable()}
		</p>
	{/if}
	{#if map && aim}
		<div class="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true">
			<div class="relative size-12 text-primary">
				<span class="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-current"></span>
				<span class="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-current"></span>
				<span class="absolute inset-3 rounded-full border-2 border-current"></span>
			</div>
		</div>
	{:else if map}
		<div class="pointer-events-none absolute inset-0">
			{#each pins as pin (pin.key)}
				<div class="absolute top-0 left-0" style:transform={at(pin.place)}>
					<button
						type="button"
						class={cn(
							"pointer-events-auto absolute bottom-0 left-0 flex h-9 w-7 -translate-x-1/2 cursor-pointer items-start justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring",
							colors[pin.tone] ?? "text-muted-foreground",
							pin.key === selected && "z-10 scale-125",
						)}
						aria-label={pin.label}
						title={pin.label}
						data-pin={pin.key}
						aria-current={pin.key === selected}
						onclick={() => onselect(pin.key)}
					>
						<svg viewBox="0 0 28 36" class="absolute inset-0 drop-shadow-sm" aria-hidden="true">
							<path
								d="M14 35C14 35 26 21.5 26 13.5A12 12 0 0 0 2 13.5C2 21.5 14 35 14 35Z"
								fill="currentColor"
								stroke="var(--background)"
								stroke-width="2"
							/>
							<circle cx="14" cy="13.5" r="7.5" fill="var(--background)" />
						</svg>
						{#if pin.count > 1}
							<span
								class="relative mt-[7px] text-[0.6875rem] leading-none font-semibold text-foreground tabular-nums"
							>
								{formatNumber(pin.count)}
							</span>
						{/if}
					</button>
				</div>
			{/each}
			{#each people as person (person.key)}
				<div class="absolute top-0 left-0" style:transform={at(person.place)}>
					<button
						type="button"
						class={cn(
							"pointer-events-auto absolute grid size-8 -translate-1/2 cursor-pointer place-items-center rounded-full border-2 border-background bg-foreground text-xs font-semibold text-background shadow-sm outline-none focus-visible:ring-3 focus-visible:ring-ring",
							person.key === selected && "z-10 scale-125",
						)}
						aria-label={person.label}
						title={person.label}
						data-person={person.key}
						aria-current={person.key === selected}
						onclick={() => onselect(person.key)}
					>
						{initials(person.name)}
					</button>
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	/* The library's own buttons and credits, in the theme's colours. */
	div :global(.maplibregl-ctrl-group),
	div :global(.maplibregl-ctrl-attrib.maplibregl-compact) {
		background: var(--card);
		color: var(--card-foreground);
	}
	div :global(.maplibregl-ctrl-group button + button) {
		border-color: var(--border);
	}
	div :global(.maplibregl-ctrl-attrib a) {
		color: inherit;
	}
	/* Its icons are black images. */
	[data-dark] :global(.maplibregl-ctrl-icon),
	[data-dark] :global(.maplibregl-ctrl-attrib-button) {
		filter: invert(1);
	}
</style>
