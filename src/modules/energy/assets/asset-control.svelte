<!--
	@component
	An asset's safe demo control (the handbook's "veilige afstandsbediening"): its confirmed setpoint
	or state, a new one within its range (or on and off), "Review change" that checks it as the
	server will (`../assets.ts`) and asks "Are you sure? … will be changed from X to Y", then the
	command: pending until the gateway's (demo) confirmation, then confirmed. Refused, with the
	reason, for an asset that's offline or monitored only; only managers send commands. Mount it per
	asset (`{#key}`), so a pending command stays with its asset.
-->
<script lang="ts">
	import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import LoaderIcon from "@lucide/svelte/icons/loader-circle";
	import LockIcon from "@lucide/svelte/icons/lock-keyhole";
	import PowerIcon from "@lucide/svelte/icons/power";

	import { getSubjectActivity } from "#lib/components/activity/activity.remote.ts";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { commandRefusal, currentValue, SETPOINT_STEP } from "../assets.ts";
	import { formatAssetValue, refusalMessage } from "../display.ts";
	import { commandEnergyAsset } from "./assets.remote.ts";
	import type { Asset } from "./types.ts";

	let { site, asset, manager }: { site: number; asset: Asset; manager: boolean } = $props();

	/** How long the demo's gateway takes to confirm a command. */
	const CONFIRM_MS = 1600;

	let status = $state<"idle" | "pending" | "confirmed">("idle");
	let before = $state<number | null>(null);
	// While the command is pending, the confirmed value is still the one before it.
	const confirmed = $derived(
		status === "pending" && before !== null ? before : currentValue(asset),
	);
	// The value being edited: the confirmed one until it's changed.
	// svelte-ignore state_referenced_locally
	let draft = $state(currentValue(asset));
	let asking = $state(false);
	let problem = $state<string | null>(null);
	let sent = $state<number | null>(null);

	const blocked = $derived(
		asset.control === "none" || !asset.online
			? refusalMessage(asset.control === "none" ? "monitor_only" : "offline", asset)
			: null,
	);

	function review() {
		const refusal = commandRefusal(asset, draft);
		problem = refusal ? refusalMessage(refusal, asset) : null;
		asking = !refusal;
	}

	async function send() {
		const value = draft;
		before = confirmed;
		status = "pending";
		const ok = await ran(
			commandEnergyAsset({ site, asset: asset.id, value }),
			m.energy_assets_command_failed(),
		);
		if (!ok) {
			status = "idle";
			return false;
		}
		sent = value;
		setTimeout(() => {
			status = "confirmed";
			void getSubjectActivity({ type: "energy_consumer", id: String(asset.id) }).refresh();
		}, CONFIRM_MS);
		return true;
	}

	const choose = (value: number) => {
		draft = value;
		problem = null;
	};
</script>

<div class="flex flex-col gap-3" data-asset-control>
	<h3 class="flex items-center gap-2 text-sm font-semibold">
		<LockIcon class="size-4 text-primary" aria-hidden="true" />
		{asset.control === "none"
			? m.energy_enum_asset_control_none()
			: m.energy_assets_control_title()}
	</h3>
	{#if asset.control === "none"}
		<p class="text-sm text-muted-foreground">{m.energy_assets_monitor_text()}</p>
	{:else}
		<div class="flex justify-between text-xs">
			<span class="text-muted-foreground">
				{asset.control === "setpoint"
					? m.energy_assets_confirmed_setpoint()
					: m.energy_assets_confirmed_state()}
			</span>
			<strong data-confirmed-value>{formatAssetValue(asset, confirmed)}</strong>
		</div>
		{#if asset.control === "setpoint"}
			<label class="flex flex-col gap-1.5 text-xs text-muted-foreground">
				{m.energy_assets_new_setpoint({
					min: formatNumber(asset.setpointMin ?? 0),
					max: formatNumber(asset.setpointMax ?? 0),
					unit: asset.setpointUnit ?? "",
				})}
				<Input
					type="number"
					inputmode="decimal"
					step={SETPOINT_STEP}
					value={draft}
					oninput={(event) => choose(event.currentTarget.valueAsNumber)}
					disabled={!!blocked || !manager || status === "pending"}
					data-setpoint-input
				/>
			</label>
		{:else}
			<div class="flex gap-2">
				{#each [1, 0] as value (value)}
					<Button
						variant={draft === value ? "default" : "outline"}
						size="sm"
						disabled={!!blocked || !manager || status === "pending"}
						onclick={() => choose(value)}
						data-switch={value ? "on" : "off"}
					>
						<PowerIcon data-icon="inline-start" />
						{value ? m.energy_asset_on() : m.energy_asset_off()}
					</Button>
				{/each}
			</div>
		{/if}
		<div>
			<Button
				size="sm"
				onclick={review}
				disabled={!!blocked || !manager || status === "pending" || draft === confirmed}
				data-review
			>
				<ArrowRightIcon data-icon="inline-start" />
				{m.energy_assets_review()}
			</Button>
		</div>
	{/if}
	{#if blocked && asset.control !== "none"}
		<p class="text-xs text-destructive" data-refusal>{blocked}</p>
	{:else if !manager && asset.control !== "none"}
		<p class="text-xs text-muted-foreground">{m.energy_assets_managers_only()}</p>
	{/if}
	{#if problem}
		<p role="alert" class="text-xs text-destructive" data-refusal>{problem}</p>
	{/if}
	{#if status === "pending"}
		<p
			class="flex items-center gap-2 text-xs text-warning"
			aria-live="polite"
			data-command="pending"
		>
			<LoaderIcon class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
			{m.energy_assets_pending()}
		</p>
	{:else if status === "confirmed" && sent !== null}
		<p
			class="flex items-center gap-2 text-xs text-success"
			aria-live="polite"
			data-command="confirmed"
		>
			<CircleCheckIcon class="size-4" aria-hidden="true" />
			{m.energy_assets_confirmed({ value: formatAssetValue(asset, sent) })}
		</p>
	{/if}
</div>

<ConfirmDialog
	bind:open={asking}
	title={m.energy_assets_confirm_title()}
	description={m.energy_assets_confirm_description({
		name: asset.name,
		from: formatAssetValue(asset, confirmed),
		to: formatAssetValue(asset, draft),
	})}
	confirmLabel={m.energy_assets_confirm()}
	onconfirm={send}
/>
