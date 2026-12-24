<!--
	@component
	What is inside the server, as layers: the shells people see, the gate every call passes, the core
	domains, the extension points the modules plug into, the services they share, and the database.
-->
<script lang="ts">
	import { cn } from "#lib/utils.ts";
	import Box from "#wiki/parts/box.svelte";
	import TermText from "#wiki/parts/term-text.svelte";
	import Term from "#wiki/parts/term.svelte";
	import type { TermId } from "#wiki/terms.ts";

	interface Layer {
		title: () => string;
		/** What explains the layer itself. */
		term?: TermId;
		text: () => string;
		boxes?: { term?: TermId; title?: () => string; text: () => string }[];
		/** How it stands out: the gate all pass, the points the modules plug into. */
		look?: "gate" | "hook";
	}

	const layers: Layer[] = [
		{
			title: m.wiki_layers_shells,
			text: m.wiki_layers_shells_what,
			boxes: [
				{ term: "office", text: m.wiki_layers_office },
				{ term: "plannerpages", text: m.wiki_layers_planner },
				{ term: "engportal", text: m.wiki_layers_engineer },
				{ term: "custportal", text: m.wiki_layers_customer },
				{ term: "devpages", text: m.wiki_layers_developer },
				{ title: m.wiki_layers_public, text: m.wiki_layers_public_what },
			],
		},
		{ title: m.wiki_term_gate, term: "gate", text: m.wiki_layers_gate_what, look: "gate" },
		{
			title: m.wiki_layers_domains,
			term: "domains",
			text: m.wiki_layers_domains_what,
			boxes: [
				{ term: "orders", text: m.wiki_layers_orders },
				{ term: "customers", text: m.wiki_layers_customers },
				{ term: "equipment", text: m.wiki_layers_equipment },
				{ term: "engineers", text: m.wiki_layers_engineers },
			],
		},
		{ title: m.wiki_term_ext, term: "ext", text: m.wiki_layers_ext_what, look: "hook" },
		{
			title: m.wiki_layers_shared,
			text: m.wiki_layers_shared_what,
			boxes: [
				{ term: "tenancy", text: m.wiki_layers_tenancy },
				{ term: "access", text: m.wiki_layers_access },
				{ term: "log", text: m.wiki_layers_log },
				{ term: "live", text: m.wiki_layers_live },
				{ term: "bell", text: m.wiki_layers_bell },
				{ term: "undo", text: m.wiki_layers_undo },
				{ term: "mail", text: m.wiki_layers_mail },
				{ term: "files", text: m.wiki_layers_files },
				{ term: "lists", text: m.wiki_layers_lists },
				{ term: "recorder", text: m.wiki_layers_recorder },
			],
		},
		{ title: m.wiki_term_db, term: "db", text: m.wiki_layers_db_what },
	];
</script>

<figure class="not-prose @container my-6 rounded-xl border bg-card p-3 text-card-foreground sm:p-4">
	<ol aria-label={m.wiki_layers_label()} class="space-y-2.5">
		{#each layers as { title, term, text, boxes, look }, index (index)}
			<li
				class={cn(
					"rounded-lg border p-3 text-sm",
					look === "gate" && "border-primary bg-primary text-primary-foreground",
					look === "hook" && "border-primary bg-primary/10",
				)}
			>
				<p class="font-semibold">
					{#if term}<Term id={term}>{title()}</Term>{:else}{title()}{/if}
				</p>
				<p class={cn("mt-0.5", !look && "text-muted-foreground")}><TermText text={text()} /></p>
				{#if boxes}
					<div class="mt-2.5 grid gap-2 @xs:grid-cols-2 @xl:grid-cols-3">
						{#each boxes as box, at (at)}
							<Box
								term={box.term}
								title={box.title?.()}
								text={box.text()}
								class="border-transparent bg-muted"
							/>
						{/each}
					</div>
				{/if}
			</li>
		{/each}
	</ol>
</figure>
