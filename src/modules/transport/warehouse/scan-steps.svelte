<!--
	@component
	The guided scan steps of a warehouse process, in their fixed order: inbound dock → pallet →
	check; putaway pallet → location → check; picking pallet → check. Each step is one input that a
	hand scanner types into (it ends with Enter), or a person by hand. The check shows what's about
	to happen; confirming sends it, and the server's rules decide.
-->
<script lang="ts">
	import ScanBarcodeIcon from "@lucide/svelte/icons/scan-barcode";
	import { toast } from "svelte-sonner";

	import { ran } from "#lib/components/form/submitted.ts";
	import { docks, type WarehouseStep } from "#modules/transport/model.ts";
	import { getWarehouse, scanPallet } from "#modules/transport/transport.remote.ts";

	let {
		step,
		dock = $bindable(),
		barcode = $bindable(),
	}: { step: WarehouseStep; dock: string; barcode: string } = $props();

	type Stage = "dock" | "pallet" | "location" | "check";
	const stages = $derived<Stage[]>(
		step === "inbound"
			? ["dock", "pallet", "check"]
			: step === "putaway"
				? ["pallet", "location", "check"]
				: ["pallet", "check"],
	);
	let index = $state(0);
	let input = $state("");
	let location = $state("");
	let sending = $state(false);
	const stage = $derived(stages[Math.min(index, stages.length - 1)]);

	// A pallet chosen from the list skips its scan.
	$effect(() => {
		if (barcode && stage === "pallet") index += 1;
	});

	const stageLabel: Record<Stage, () => string> = {
		dock: m.transport_scan_stage_dock,
		pallet: m.transport_scan_stage_pallet,
		location: m.transport_scan_stage_location,
		check: m.transport_scan_stage_check,
	};
	const placeholder: Record<Stage, () => string> = {
		dock: m.transport_scan_dock_placeholder,
		pallet: m.transport_scan_pallet_placeholder,
		location: m.transport_scan_location_placeholder,
		check: m.transport_scan_stage_check,
	};

	function reset() {
		index = 0;
		input = "";
		location = "";
		barcode = "";
	}

	function next() {
		const value = input.trim();
		if (!value) return;
		if (stage === "dock") {
			const found = docks.find(
				(each) =>
					each.toLowerCase() === value.toLowerCase() ||
					each.replace(/\D/g, "") === value.replace(/\D/g, ""),
			);
			if (!found) {
				toast.error(m.transport_scan_unknown_dock());
				return;
			}
			dock = found;
		} else if (stage === "pallet") barcode = value;
		else if (stage === "location") location = value.toUpperCase();
		input = "";
		index += 1;
	}

	async function confirm() {
		sending = true;
		const ok = await ran(
			scanPallet({
				step,
				barcode,
				dock: step === "inbound" ? dock : undefined,
				location: step === "putaway" ? location : undefined,
			}),
		);
		sending = false;
		if (ok) toast.success(m.transport_scan_done({ barcode }));
		await getWarehouse().refresh();
		reset();
	}
</script>

<div class="flex flex-col gap-4" data-scan-steps={step}>
	<ol class="flex flex-wrap items-center gap-2 text-xs">
		{#each stages as each, i (each)}
			<li
				class="flex items-center gap-1.5 {i === index
					? 'font-medium text-primary'
					: i < index
						? 'text-success'
						: 'text-muted-foreground'}"
			>
				<span
					class="flex size-5 items-center justify-center rounded-full border border-current text-[0.65rem]"
				>
					{i + 1}
				</span>
				{stageLabel[each]()}
				{#if i < stages.length - 1}<span class="text-muted-foreground">›</span>{/if}
			</li>
		{/each}
	</ol>

	<div class="flex flex-col gap-1 text-sm">
		{#if step === "inbound"}
			<span class="text-muted-foreground">{m.transport_scan_receiving_dock()}</span>
			<span class="text-2xl font-semibold">{dock}</span>
		{/if}
		{#if barcode}
			<span class="font-mono" data-scanned-pallet>{m.transport_scan_pallet_is({ barcode })}</span>
		{/if}
		{#if location}
			<span class="font-mono">{m.transport_scan_location_is({ location })}</span>
		{/if}
	</div>

	{#if stage === "check"}
		<div class="flex flex-wrap gap-2">
			<Button onclick={confirm} disabled={sending} data-confirm-scan>
				{m.transport_scan_confirm()}
			</Button>
			<Button variant="outline" onclick={reset}>{m.transport_scan_restart()}</Button>
		</div>
	{:else}
		<form
			class="flex gap-2"
			onsubmit={(event) => {
				event.preventDefault();
				next();
			}}
		>
			<InputGroup.Root class="flex-1">
				<InputGroup.Addon>
					<ScanBarcodeIcon />
				</InputGroup.Addon>
				<InputGroup.Input
					bind:value={input}
					placeholder={placeholder[stage]()}
					aria-label={stageLabel[stage]()}
					autocomplete="off"
					data-scan-input={stage}
				/>
			</InputGroup.Root>
			<Button type="submit" variant="secondary">{m.transport_scan_button()}</Button>
		</form>
	{/if}
</div>
