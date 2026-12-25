<!--
	@component
	The parts on an order that aren't in the catalogue, to add to (`canChange`), change and remove, on
	the order's page in the office (`priced`) and in the engineer portal. `add(name)` opens the dialog
	for a new one from outside, e.g. from the portal's search for a material.
-->
<script lang="ts">
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import type { ComponentProps } from "svelte";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import { formatCents } from "#lib/i18n/index.ts";

	import { formatQuantity } from "../display.ts";
	import type { MaterialUnit } from "../model.ts";
	import LoosePartDialog from "./loose-part-dialog.svelte";
	import type { deleteFieldPart, deleteOfficePart } from "./loose-parts.remote.ts";

	interface Part {
		id: number;
		version: number;
		name: string;
		quantity: number;
		unit: MaterialUnit;
		unitPrice?: number | null;
	}

	let {
		orderId,
		parts,
		canChange,
		save,
		remove,
		priced = false,
		size = "sm",
	}: {
		orderId: number;
		parts: readonly Part[];
		canChange: boolean;
		save: ComponentProps<typeof LoosePartDialog>["save"];
		remove: typeof deleteOfficePart | typeof deleteFieldPart;
		/** Whether they show what they cost: in the office only. */
		priced?: boolean;
		/** `lg` for the engineer portal's large buttons on a phone. */
		size?: "sm" | "lg";
	} = $props();

	let editing = $state.raw<ComponentProps<typeof LoosePartDialog>["part"]>({});
	let open = $state(false);
	let removed = $state.raw<Part>();
	const removing = new ShownRecord(() => removed);

	function edit(part: typeof editing) {
		editing = part;
		open = true;
	}

	/** Opens the dialog for a new part, called `name` already if that's known. */
	export const add = (name = "") => edit({ name });
</script>

<div class="flex flex-col gap-3">
	{#if parts.length}
		<ul class="flex flex-col divide-y">
			{#each parts as part (part.id)}
				<li class="flex items-center gap-2 py-2 text-sm" data-loose-part>
					<span class="min-w-0 flex-1">
						<span class="font-medium">{part.name}</span>
						{#if priced}
							<span class="block text-muted-foreground">
								{part.unitPrice == null
									? m.materials_loose_no_price()
									: formatCents(part.unitPrice)}
							</span>
						{/if}
					</span>
					<span class="text-muted-foreground tabular-nums">
						{formatQuantity(part.quantity, part.unit)}
					</span>
					{#if canChange}
						<Button
							variant="ghost"
							size={size === "lg" ? "icon-lg" : "icon-sm"}
							aria-label={m.materials_loose_edit({ name: part.name })}
							onclick={() => edit(part)}
						>
							<PencilIcon />
						</Button>
						<Button
							variant="ghost"
							size={size === "lg" ? "icon-lg" : "icon-sm"}
							aria-label={m.materials_loose_remove({ name: part.name })}
							onclick={() => {
								removed = part;
								removing.open = true;
							}}
						>
							<Trash2Icon />
						</Button>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	{#if canChange}
		<Button variant="outline" {size} class="self-start" onclick={() => add()}>
			<PlusIcon data-icon="inline-start" />
			{size === "lg" ? m.materials_loose_add_first() : m.materials_loose_add()}
		</Button>
	{/if}
</div>

<LoosePartDialog {orderId} {save} part={editing} {priced} bind:open />

<ConfirmDialog
	bind:open={removing.open}
	form={remove.for(removing.key)}
	hidden={{ id: removing.record ? String(removing.record.id) : "", version: removing.version }}
	title={m.materials_loose_remove_title()}
	description={m.materials_loose_remove_description({ name: removing.record?.name ?? "" })}
	confirmLabel={m.common_delete()}
	confirmIcon={Trash2Icon}
	destructive
	done={m.materials_loose_removed()}
/>
