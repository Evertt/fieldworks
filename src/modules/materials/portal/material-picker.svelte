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

	import { getSuggestedMaterials } from "./field-materials.remote.ts";
	import { materialsFound } from "./material-choice.ts";

	interface Choice {
		id: number;
		sku: string;
		serial?: string | null;
		name: string;
	}

	let {
		orderId,
		field,
		value,
		materials,
		van,
		onchoose,
		onoutside,
	}: {
		orderId: number;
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

	// Don't move the catalogue under someone's finger when the network is slow.
	const request = $derived(
		open ? { started: performance.now(), query: getSuggestedMaterials(orderId) } : null,
	);
	const hints = $derived.by(() => {
		const parts = request?.query.current;
		return parts && performance.now() - request.started <= 300 ? parts : [];
	});
	const suggestions = $derived(
		typed
			? []
			: hints.flatMap(({ id, serial }) => {
					const part = materials.find((item) => item.id === id);
					return part ? [{ ...part, serial }] : [];
				}),
	);

	// A promoted item appears once. Typing restores the entire catalogue.
	const catalogue = $derived(
		suggestions.length
			? materials.filter((item) => !suggestions.some(({ id }) => id === item.id))
			: materials,
	);
	const found = $derived(materialsFound(catalogue, text, ({ id }) => !!van?.holds.has(id)));

	const name = (each: Choice) =>
		[each.serial, `${each.name} (${each.sku})`].filter(Boolean).join(" · ");

	function close() {
		open = false;
		text = "";
	}
</script>

{#snippet option(each: Choice, shortcut = false)}
	<ComboboxOption
		value={String(each.id)}
		label={shortcut && van?.holds.has(each.id)
			? `${name(each)} · ${m.materials_portal_in_van()}`
			: name(each)}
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
	{#if suggestions.length}
		<Command.Group heading={m.materials_portal_suggested()}>
			{#each suggestions as each (each.id)}
				{@render option(each, true)}
			{/each}
		</Command.Group>
	{/if}
	{#if found.exact}
		{@render option(found.exact, true)}
	{/if}
	{#if van && found.theirs.length}
		<Command.Group heading={van.name}>
			{#each found.theirs as each (each.id)}
				{@render option(each)}
			{/each}
		</Command.Group>
	{/if}
	{#if found.others.length}
		<Command.Group
			heading={found.theirs.length || suggestions.length ? m.materials_portal_other() : undefined}
		>
			{#each found.others as each (each.id)}
				{@render option(each)}
			{/each}
		</Command.Group>
	{:else if !found.theirs.length && !found.exact && !suggestions.length}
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
