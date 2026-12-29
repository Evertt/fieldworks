<!--
	@component
	Every module and the ones it builds on, as the manifests say: a solid arrow to one it needs, a
	dashed one to one it uses when that's on. Choosing a module lights up its arrows and says how it
	works, where it shows and what it plugs into.
-->
<script lang="ts">
	import app from "virtual:wiki-app";

	import { type ModuleId, moduleIds } from "#lib/modules/ids.ts";
	import { cn } from "#lib/utils.ts";
	import { pageHref } from "#wiki/pages.ts";
	import TermText from "#wiki/parts/term-text.svelte";
	import { terms } from "#wiki/terms.ts";

	import { partOfModule } from "../data-model/data-model.ts";
	import { moduleEdges } from "../module-map/module-map.ts";
	import {
		hookNames,
		linkShape,
		linksDrawing,
		linksOf,
		namesOf,
		placeNames,
		placeOf,
	} from "./module-links.ts";

	const { width, height, nodeWidth, nodeHeight } = linksDrawing;
	const edges = moduleEdges();

	let chosen = $state<ModuleId>("parts-shop");

	const links = $derived(linksOf(chosen, edges));
	const near = $derived(new Set([...links.needs, ...links.uses, ...links.usedBy]));
	const part = $derived(partOfModule(chosen));
	const isHot = (edge: { from: ModuleId; to: ModuleId }) =>
		edge.from === chosen || edge.to === chosen;
	/** The chosen module's arrows last, on top of the others. */
	const drawn = $derived(edges.toSorted((a, b) => Number(isHot(a)) - Number(isHot(b))));
	const link = "text-primary underline-offset-4 hover:underline focus-visible:underline";
</script>

{#snippet modulesRow(title: string, ids: ModuleId[])}
	{#if ids.length}
		<div>
			<dt class="font-medium">{title}</dt>
			<dd class="text-muted-foreground">
				{#each ids as id, index (id)}{index ? ", " : ""}<Button
						variant="link"
						class="inline h-auto p-0 text-sm font-normal whitespace-normal"
						onclick={() => (chosen = id)}>{terms[id].title()}</Button
					>{/each}
			</dd>
		</div>
	{/if}
{/snippet}

{#snippet namesRow(title: string, names: string[])}
	{#if names.length}
		<div>
			<dt class="font-medium">{title}</dt>
			<dd class="text-muted-foreground"><TermText text={names.join(", ")} /></dd>
		</div>
	{/if}
{/snippet}

<figure class="not-prose @container my-6 rounded-xl border bg-card p-3 text-card-foreground sm:p-4">
	<!-- Scrolls sideways where the page is narrower than the drawing. -->
	<div class="overflow-x-auto pb-1">
		<div
			role="group"
			aria-label={m.wiki_links_label()}
			class="relative mx-auto"
			style="width: {width}px; height: {height}px"
		>
			<svg {width} {height} class="absolute inset-0" aria-hidden="true">
				{#each drawn as edge (`${edge.from}-${edge.to}`)}
					{const shape = $derived(linkShape(edge))}
					{const hot = $derived(isHot(edge))}
					<g
						data-from={edge.from}
						data-to={edge.to}
						data-active={hot || undefined}
						class={hot
							? "fill-primary stroke-primary"
							: "fill-muted-foreground stroke-muted-foreground opacity-50"}
					>
						<path
							d={shape.path}
							fill="none"
							stroke-width={hot ? 2.25 : 1.25}
							stroke-dasharray={edge.kind === "enhances" ? "5 4" : undefined}
						/>
						<polygon points={shape.head} stroke="none" />
					</g>
				{/each}
			</svg>
			{#each moduleIds as id (id)}
				{const place = $derived(placeOf(id))}
				<Button
					variant={id === chosen ? "default" : "outline"}
					aria-current={id === chosen ? "true" : undefined}
					data-module-link={id}
					class={cn(
						"absolute min-h-0 rounded-lg px-1.5 py-0 text-xs leading-tight whitespace-normal shadow-none",
						id !== chosen && "bg-card dark:bg-card",
						near.has(id) && "border-primary bg-accent dark:border-primary dark:bg-accent",
					)}
					style="left: {place.x}px; top: {place.y}px; width: {nodeWidth}px; height: {nodeHeight}px"
					onclick={() => (chosen = id)}
				>
					{terms[id].title()}
				</Button>
			{/each}
		</div>
	</div>
	<ul class="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
		<li class="flex items-center gap-2">
			<span class="w-6 border-t-2 border-muted-foreground"></span>{m.wiki_links_solid()}
		</li>
		<li class="flex items-center gap-2">
			<span class="w-6 border-t-2 border-dashed border-muted-foreground"
			></span>{m.wiki_links_dashed()}
		</li>
	</ul>

	<div class="mt-4 border-t pt-3 text-sm" aria-live="polite" data-testid="module-links-chosen">
		<p class="text-base font-semibold">
			<a href={pageHref(`modules/${chosen}`)} class={link}>{terms[chosen].title()}</a>
		</p>
		{#each terms[chosen].text().split("\n\n") as paragraph, index (index)}
			<p class="mt-1.5 leading-relaxed"><TermText text={paragraph} /></p>
		{/each}
		<dl class="mt-3 grid gap-x-6 gap-y-3 @md:grid-cols-2">
			{@render modulesRow(m.wiki_links_needs(), links.needs)}
			{@render modulesRow(m.wiki_links_uses(), links.uses)}
			{@render modulesRow(m.wiki_links_used_by(), links.usedBy)}
			{@render namesRow(m.wiki_links_shows_on(), namesOf(app.modules[chosen].places, placeNames))}
			{@render namesRow(m.wiki_links_plugs_into(), namesOf(app.modules[chosen].hooks, hookNames))}
			<div>
				<dt class="font-medium">{m.wiki_term_tables()}</dt>
				<dd>
					<a href="{pageHref('internals/data-model')}?part={part.id}" class={link}>{part.title()}</a
					>
				</dd>
			</div>
		</dl>
	</div>
</figure>
