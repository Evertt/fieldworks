<!--
	@component
	The material of a line on a job, in the engineer portal: found by typing words of its name or its
	number, in the list the page has already, so it also works without a connection. What's in their
	own van comes first. For a part that isn't in the list, `onoutside` gets what was typed.
-->
<script lang="ts">
	import type { RemoteFormField } from "$app/server";
	import KeyboardIcon from "@lucide/svelte/icons/keyboard";
	import PackagePlusIcon from "@lucide/svelte/icons/package-plus";
	import ScanBarcodeIcon from "@lucide/svelte/icons/scan-barcode";
	import ScanTextIcon from "@lucide/svelte/icons/scan-text";
	import type { DetectedBarcode } from "barcode-detector/ponyfill";
	import { untrack } from "svelte";

	import CodeScanner from "#lib/components/code-scanner.svelte";
	import ComboboxOption from "#lib/components/form/combobox-option.svelte";
	import Combobox from "#lib/components/form/combobox.svelte";
	import { historyDialog } from "#lib/components/history-dialog.svelte.ts";
	import LabelReader, { canReadLabel } from "#lib/components/label-reader.svelte";

	import { materialsFound, scannedMaterials } from "./material-choice.ts";
	import { getSuggestedMaterials } from "./materials.remote.ts";

	interface Choice {
		id: number;
		sku: string;
		supplierCode?: string | null;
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
		onchoose: (id: string, scanned?: boolean) => void;
		onoutside: (name: string) => void;
	} = $props();

	let open = $state(untrack(() => !value));
	let text = $state("");
	const scanner = historyDialog("material-scan");
	const picker = $props.id();
	let reader = $state.raw<ReturnType<typeof LabelReader>>();
	let scanned = $state.raw<number[]>();
	const typed = $derived(text.trim());
	const narrowed = $derived(
		scanned && !typed ? materials.filter(({ id }) => scanned?.includes(id)) : null,
	);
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
		typed || narrowed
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
	const found = $derived(
		materialsFound(narrowed ?? catalogue, text, ({ id }) => !!van?.holds.has(id)),
	);

	const name = (each: Choice) =>
		[each.serial, `${each.name} (${each.sku})`].filter(Boolean).join(" · ");

	function close() {
		open = false;
		text = "";
		scanned = undefined;
	}

	function readCodes(frame: DetectedBarcode[]) {
		const matches = scannedMaterials(materials, frame);
		if (!matches.length) return false;
		scanner.open = false;
		if (matches.length === 1) {
			close();
			onchoose(String(matches[0].id), true);
		} else {
			text = "";
			scanned = matches.map(({ id }) => id);
			open = true;
		}
		return true;
	}

	function searchInstead() {
		scanner.open = false;
		scanned = undefined;
		open = true;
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
	bind:text={
		() => text,
		(query) => {
			text = query;
			if (query) scanned = undefined;
		}
	}
>
	{#snippet searchAction()}
		{#if canReadLabel}
			<Button
				type="button"
				variant="ghost"
				size="icon-lg"
				class="size-11"
				aria-label={m.common_read_plate()}
				onclick={() => {
					open = false;
					reader?.start();
				}}
			>
				<ScanTextIcon class="size-5" />
			</Button>
		{/if}
		<Button
			type="button"
			variant="ghost"
			size="icon-lg"
			class="size-11"
			aria-label={m.materials_scan()}
			onclick={() => {
				open = false;
				scanner.show(picker);
			}}
		>
			<ScanBarcodeIcon class="size-5" />
		</Button>
	{/snippet}
	{#if narrowed}
		<p class="px-2 py-1 text-sm text-muted-foreground" role="status">
			{narrowed.length === 1 ? m.materials_portal_choose() : m.materials_scan_multiple()}
		</p>
	{/if}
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
	{#if !narrowed}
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
					{typed
						? m.materials_portal_outside({ name: typed })
						: m.materials_portal_outside_unnamed()}
				</span>
			</Command.Item>
		</Command.Group>
	{/if}
</Combobox>
{#if canReadLabel}
	<LabelReader
		bind:this={reader}
		entries={materials.map((part) => ({
			id: part.id,
			article: part.sku,
			supplierCode: part.supplierCode,
			name: [name(part), part.supplierCode].filter(Boolean).join(" · "),
		}))}
		onchoose={(id) => {
			text = "";
			scanned = [id];
			open = true;
		}}
	/>
{/if}

{#if scanner.open && scanner.value === picker}
	<CodeScanner
		formats={["code_128", "code_39", "ean_13", "ean_8", "upc_a", "itf", "data_matrix", "qr_code"]}
		title={m.materials_scan()}
		hint={m.materials_scan_hint()}
		foreignHint={m.materials_scan_unknown()}
		denied={m.materials_scan_denied()}
		unavailable={m.materials_scan_unavailable()}
		onread={readCodes}
		onclose={searchInstead}
	>
		{#snippet children(_, stop)}
			<Button
				type="button"
				variant="secondary"
				class="primary-action"
				onclick={() => {
					stop();
					searchInstead();
				}}
			>
				<KeyboardIcon data-icon="inline-start" />
				{m.materials_scan_search()}
			</Button>
		{/snippet}
	</CodeScanner>
{/if}
