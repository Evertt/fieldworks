<!--
	@component
	The database's tables, part by part, with their columns and what refers to what. Choosing a table
	says what it holds and lights up its lines; the coloured name beside a column goes to the table it
	refers to, in its own part if it isn't in this one. `?table=` and `?part=` open it at a table or a
	part, which is how the explanations link here.
-->
<script lang="ts">
	import { page } from "$app/state";

	import { formatNumber } from "#lib/i18n/format.ts";
	import { cn } from "#lib/utils.ts";

	import { core, drawingOf, findTable, partOf, parts, tables } from "./data-model.ts";
	import { tableNotes } from "./table-notes.ts";

	const id = $props.id();
	const all = [core, ...parts];

	const linked = $derived.by(() => {
		const name = page.url.searchParams.get("table");
		return name && name in tables ? name : null;
	});
	let chosen = $derived(linked);
	let partId = $derived(
		(linked && partOf(linked)?.id) ?? page.url.searchParams.get("part") ?? core.id,
	);
	/** The table to scroll to: a new object for each jump, so the same table can be jumped to again. */
	let jump = $derived(linked ? { to: linked } : null);
	let missing = $state(false);

	const part = $derived(all.find((candidate) => candidate.id === partId) ?? core);
	const drawing = $derived(drawingOf(part));
	const lines = $derived(
		drawing.lines
			.map((line) => ({ ...line, hot: line.from === chosen || line.to === chosen }))
			.sort((a, b) => Number(a.hot) - Number(b.hot)),
	);

	function show(next: string) {
		partId = next;
		chosen = null;
		jump = null;
		missing = false;
	}

	/** Goes to a table: here if this part has it, else in its own. */
	function goTo(table: string) {
		if (!part.tables.includes(table)) partId = partOf(table)?.id ?? core.id;
		chosen = table;
		jump = { to: table };
		missing = false;
	}

	function find(text: string) {
		const table = findTable(text);
		if (table) goTo(table);
		missing = !table && text.trim() !== "";
	}

	function scrollToJump(node: HTMLElement) {
		const box = drawing.boxes.find((candidate) => candidate.name === jump?.to);
		node.scrollTo(box ? { left: box.x - 60, top: box.y - 40 } : { left: 0, top: 0 });
	}
</script>

<figure class="not-prose my-6 rounded-xl border bg-card text-card-foreground">
	<div class="space-y-3 border-b p-3 sm:p-4">
		<div class="flex flex-wrap gap-3">
			<div class="space-y-1">
				<Label for="{id}-part">{m.wiki_data_part()}</Label>
				<NativeSelect.Root
					id="{id}-part"
					bind:value={() => part.id, (value) => show(String(value))}
				>
					{#each all as option (option.id)}
						<NativeSelect.Option value={option.id}>{option.title()}</NativeSelect.Option>
					{/each}
				</NativeSelect.Root>
			</div>
			<div class="min-w-48 flex-1 space-y-1">
				<Label for="{id}-find">{m.wiki_data_find()}</Label>
				<Input
					id="{id}-find"
					list="{id}-names"
					autocomplete="off"
					placeholder="order_site"
					onchange={(event) => find(event.currentTarget.value)}
				/>
				<datalist id="{id}-names">
					{#each Object.keys(tables).sort() as name (name)}<option value={name}></option>{/each}
				</datalist>
			</div>
		</div>
		<p class="min-h-10 text-sm text-muted-foreground" aria-live="polite" data-testid="table-note">
			{#if missing}
				{m.wiki_data_none()}
			{:else if chosen}
				<code class="font-mono font-semibold text-foreground">{chosen}</code>
				{tableNotes[chosen]()}
				{#if part === core}{m.wiki_data_belongs({ part: partOf(chosen)!.title() })}{/if}
			{:else if part === core}
				{m.wiki_data_core_hint()}
			{:else}
				{m.wiki_data_hint({ count: formatNumber(part.tables.length) })}
			{/if}
		</p>
	</div>
	<div
		class="max-h-[75vh] overflow-auto"
		role="region"
		aria-label={m.wiki_data_label()}
		{@attach scrollToJump}
	>
		<div class="relative" style="width: {drawing.width}px; height: {drawing.height}px">
			<svg
				width={drawing.width}
				height={drawing.height}
				class="absolute inset-0"
				aria-hidden="true"
			>
				{#each lines as line, index (index)}
					<g
						data-active={line.hot || undefined}
						class={line.hot
							? "fill-primary stroke-primary"
							: "fill-muted-foreground stroke-muted-foreground opacity-50"}
					>
						<path d={line.path} fill="none" stroke-width={line.hot ? 2.25 : 1.25} />
						<polygon points={line.head} stroke="none" />
					</g>
				{/each}
			</svg>
			{#each drawing.boxes as box (box.name)}
				<div
					data-table={box.name}
					class={cn(
						"absolute rounded-lg border bg-card text-xs",
						box.outside && "bg-muted",
						box.name === chosen && "border-warning ring-2 ring-warning",
					)}
					style="left: {box.x}px; top: {box.y}px; width: {box.width}px; height: {box.height}px"
				>
					<Button
						variant="ghost"
						aria-current={box.name === chosen ? "true" : undefined}
						title={tableNotes[box.name]()}
						class={cn(
							"h-[31px] min-h-0 w-full justify-start rounded-[7px] px-2.5 py-0 font-mono text-xs font-semibold",
							!box.outside &&
								"rounded-b-none bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground dark:hover:bg-primary/90",
						)}
						onclick={() => (box.outside ? goTo(box.name) : (chosen = box.name))}
					>
						{box.name}
					</Button>
					{#if box.rows.length}
						<ul class="font-mono text-[0.6875rem]">
							{#each box.rows as row (row.name)}
								{const to = $derived(row.to)}
								<li class="flex h-5 items-center justify-between gap-2 px-2.5">
									<span class={cn("shrink-0", row.key && "font-bold")}>{row.name}</span>
									{#if to}
										<Button
											variant="link"
											class="h-5 min-h-0 min-w-0 shrink p-0 font-mono text-[0.6875rem] font-normal"
											aria-label={m.wiki_data_go({ table: to })}
											onclick={() => goTo(to)}><span class="truncate">{to}</span></Button
										>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			{/each}
		</div>
	</div>
	<figcaption class="border-t p-3 text-xs text-muted-foreground sm:px-4">
		{m.wiki_data_caption()}
	</figcaption>
</figure>
