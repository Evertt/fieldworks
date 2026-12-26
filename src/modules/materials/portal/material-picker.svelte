<!--
	@component
	The material of a line on a job, in the engineer portal: found by typing words of its name or its
	number, in the list the page has already, so it also works without a connection. What's in their
	own van comes first. For a part that isn't in the list, `onoutside` gets what was typed.
-->
<script lang="ts">
	import type { RemoteFormField } from "$app/server";
	import PackagePlusIcon from "@lucide/svelte/icons/package-plus";
	import { untrack } from "svelte";

	import ComboboxOption from "#lib/components/form/combobox-option.svelte";
	import Combobox from "#lib/components/form/combobox.svelte";

	import { materialsFound } from "./material-choice.ts";

	interface Choice {
		id: number;
		sku: string;
		name: string;
	}

	let {
		field,
		value,
		materials,
		van,
		onchoose,
		onoutside,
	}: {
		field: RemoteFormField<string>;
		/** The chosen material's id; empty for a new line, which opens the list right away. */
		value: string;
		materials: readonly Choice[];
		/** Their own van, with the ids of the materials in it. */
		van?: { name: string; holds: ReadonlySet<number> };
		onchoose: (id: string) => void;
		onoutside: (name: string) => void;
	} = $props();

	let open = $state(untrack(() => !value));
	let text = $state("");
	const typed = $derived(text.trim());
	const chosen = $derived(materials.find(({ id }) => String(id) === value));
	const found = $derived(materialsFound(materials, text, ({ id }) => !!van?.holds.has(id)));

	const name = (each: Choice) => `${each.name} (${each.sku})`;

	function close() {
		open = false;
		text = "";
	}
</script>

{#snippet option(each: Choice)}
	<ComboboxOption
		value={String(each.id)}
		label={name(each)}
		chosen={String(each.id) === value}
		class="min-h-11"
		onchoose={() => {
			onchoose(String(each.id));
			close();
		}}
	/>
{/snippet}

<Combobox
	{field}
	{value}
	chosen={chosen && name(chosen)}
	placeholder={m.materials_portal_choose()}
	search={m.materials_portal_search()}
	label={m.materials_portal_material()}
	class="h-11"
	bind:open
	bind:text
>
	{#if van && found.theirs.length}
		<Command.Group heading={van.name}>
			{#each found.theirs as each (each.id)}
				{@render option(each)}
			{/each}
		</Command.Group>
	{/if}
	{#if found.others.length}
		<Command.Group heading={found.theirs.length ? m.materials_portal_other() : undefined}>
			{#each found.others as each (each.id)}
				{@render option(each)}
			{/each}
		</Command.Group>
	{:else if !found.theirs.length}
		<p class="px-2 py-4 text-center text-sm text-muted-foreground" role="status">
			{m.materials_portal_found_none()}
		</p>
	{/if}
	{#if found.more}
		<p class="px-2 py-1.5 text-xs text-muted-foreground">{m.materials_portal_more()}</p>
	{/if}
	<Command.Group class="border-t">
		<Command.Item
			value="outside"
			class="min-h-11"
			onSelect={() => {
				onoutside(typed);
				close();
			}}
		>
			<PackagePlusIcon />
			<span>
				{typed ? m.materials_portal_outside({ name: typed }) : m.materials_portal_outside_unnamed()}
			</span>
		</Command.Item>
	</Command.Group>
</Combobox>
