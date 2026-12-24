<!--
	@component
	The system as a whole: the people, the app and the browser they use, the server with its parts,
	and the systems it talks to. How many modules and tables there are comes from the app itself. On
	a phone the columns beside the server go above and below it.
-->
<script lang="ts">
	import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
	import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
	import app from "virtual:wiki-app";

	import { formatNumber } from "#lib/i18n/format.ts";
	import { moduleIds } from "#lib/modules/ids.ts";
	import Box from "#wiki/parts/box.svelte";
	import TermText from "#wiki/parts/term-text.svelte";
	import Term from "#wiki/parts/term.svelte";
	import type { TermId } from "#wiki/terms.ts";

	interface Item {
		term: TermId;
		title?: () => string;
		text: () => string;
	}

	/** `at`: the tenths of the width the person stands above; the planner uses the app and the browser. */
	const people: (Item & { at: string })[] = [
		{ term: "customer", text: m.wiki_map_customer, at: "@xl:col-span-2" },
		{ term: "engineer", text: m.wiki_map_engineer, at: "@xl:col-span-2" },
		{ term: "planner", text: m.wiki_map_planner, at: "@xl:col-span-2" },
		{ term: "owner", text: m.wiki_map_owner, at: "@xl:col-span-2" },
		{ term: "developer", text: m.wiki_map_developer, at: "@xl:col-span-2" },
	];
	const parts: Item[] = [
		{ term: "gate", title: m.wiki_map_pages, text: m.wiki_map_pages_what },
		{ term: "domains", text: m.wiki_map_domains_what },
		{
			term: "module",
			title: m.wiki_map_modules,
			text: () => m.wiki_map_modules_what({ count: formatNumber(moduleIds.length) }),
		},
		{
			term: "db",
			text: () => m.wiki_map_db_what({ count: formatNumber(Object.keys(app.tables).length) }),
		},
		{ term: "live", title: m.wiki_map_live, text: m.wiki_map_live_what },
		{ term: "jobs", text: m.wiki_map_jobs_what },
	];
	const incoming: Item[] = [
		{ term: "salvo", text: m.wiki_map_salvo_what },
		{ term: "feed", text: m.wiki_map_feed_what },
		{ term: "clock", text: m.wiki_map_clock_what },
	];
	const outgoing: Item[] = [
		{ term: "mail", text: m.wiki_map_mail_what },
		{ term: "files", text: m.wiki_map_files_what },
		{ term: "claude", text: m.wiki_map_claude_what },
	];
</script>

{#snippet down(text?: string)}
	<p class="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
		<ArrowDownIcon class="size-4 shrink-0" aria-hidden="true" />{text}
	</p>
{/snippet}

{#snippet outside(title: string, items: Item[])}
	<div class="flex flex-col justify-center gap-2">
		<p class="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
			{title}<ArrowRightIcon class="size-4 rotate-90 @xl:rotate-0" aria-hidden="true" />
		</p>
		<div class="grid gap-2 @sm:grid-cols-3 @xl:grid-cols-1">
			{#each items as { term, text } (term)}
				<Box {term} text={text()} class="border-dashed" />
			{/each}
		</div>
	</div>
{/snippet}

<figure class="not-prose @container my-6 rounded-xl border bg-card p-3 text-card-foreground sm:p-4">
	<div role="group" aria-label={m.wiki_map_label()} class="space-y-2">
		<div class="grid grid-cols-2 gap-2 @xl:grid-cols-10">
			{#each people as { term, text, at } (term)}
				<Box {term} text={text()} class="bg-muted text-center {at}" />
			{/each}
		</div>
		<div class="hidden grid-cols-10 @xl:grid" aria-hidden="true">
			<div class="col-span-2">{@render down()}</div>
			<div class="col-span-2">{@render down()}</div>
			<div>{@render down()}</div>
			<div>{@render down()}</div>
			<div class="col-span-2">{@render down()}</div>
			<div class="col-span-2">{@render down()}</div>
		</div>
		<div class="@xl:hidden">{@render down()}</div>
		<div class="grid grid-cols-1 gap-2 @xl:grid-cols-2">
			<div
				class="relative rounded-lg bg-primary p-3 text-center text-sm leading-snug text-primary-foreground"
			>
				<p class="font-semibold"><Term id="app" cover /></p>
				<p class="mt-1 text-xs">{m.wiki_map_app_what()}</p>
				<p class="mt-1 text-xs"><TermText text={m.wiki_map_app_shells()} raised /></p>
				<p class="mt-1 text-xs">{m.wiki_map_app_offline()}</p>
			</div>
			<div
				class="rounded-lg bg-primary p-3 text-center text-sm leading-snug text-primary-foreground"
			>
				<p class="font-semibold">{m.wiki_map_browser()}</p>
				<p class="mt-1 text-xs"><TermText text={m.wiki_map_browser_shells()} /></p>
				<p class="mt-1 text-xs"><TermText text={m.wiki_map_browser_more()} /></p>
				<p class="mt-1 text-xs"><TermText text={m.wiki_map_browser_worker()} /></p>
			</div>
		</div>
		<div class="grid grid-cols-2 gap-2">
			{@render down(m.wiki_map_https_app())}
			{@render down(m.wiki_map_https())}
		</div>
		<div class="grid gap-3 @xl:grid-cols-[8.75rem_minmax(0,1fr)_8.75rem]">
			{@render outside(m.wiki_map_comes_in(), incoming)}
			<div class="rounded-xl border-2 border-primary bg-primary/10 p-2.5">
				<p class="mb-2 text-center font-semibold"><Term id="server" /></p>
				<div class="grid gap-2 @xs:grid-cols-2">
					{#each parts as { term, title, text } (term)}
						<Box {term} title={title?.()} text={text()} />
					{/each}
				</div>
			</div>
			{@render outside(m.wiki_map_goes_out(), outgoing)}
		</div>
		<p class="pt-2 text-sm font-semibold">{m.wiki_map_runs_on()}</p>
		<div class="grid gap-2 @sm:grid-cols-2">
			<Box term="cloudflare" text={m.wiki_map_cloudflare_what()} class="bg-muted" />
			<Box term="node" title={m.wiki_map_node()} text={m.wiki_map_node_what()} class="bg-muted" />
		</div>
	</div>
	<figcaption class="mt-3 text-xs text-muted-foreground">
		<TermText text={m.wiki_map_caption()} />
	</figcaption>
</figure>
