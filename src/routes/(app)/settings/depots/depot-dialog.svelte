<script lang="ts">
	import MapPinIcon from "@lucide/svelte/icons/map-pin";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import PlusIcon from "@lucide/svelte/icons/plus";

	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import { type getDepotSettings, setDepot } from "./depots.remote.ts";

	let { depot }: { depot?: Awaited<ReturnType<typeof getDepotSettings>>[number] } = $props();

	const shown = new ShownRecord(() => depot);
	const base = $derived(shown.record);
	const title = $derived(
		base ? m.settings_depot_edit({ name: base.name }) : m.settings_depot_add(),
	);
	const form = $derived(setDepot.for(shown.key));
	const fields = $derived(form.fields);
	const address = $derived(fields.address.value() ?? base?.address);
	const latitude = $derived(fields.latitude.dirty() ? fields.latitude.value() : base?.latitude);
	const longitude = $derived(fields.longitude.dirty() ? fields.longitude.value() : base?.longitude);
	const pin = $derived(
		latitude != null && longitude != null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
			? `${latitude},${longitude}`
			: null,
	);
	// A confirmation belongs to this opening and these exact details.
	const location = $derived({ key: shown.key, address, latitude, longitude });
	let confirmed = $state.raw<typeof location>();

	// Google Maps copies both coordinates. Require a space after the comma so a single
	// Dutch decimal (52,04) stays a single number.
	function pastePoint(event: ClipboardEvent) {
		const pair = event.clipboardData
			?.getData("text")
			.trim()
			.match(/^(-?\d+(?:\.\d+)?),\s+(-?\d+(?:\.\d+)?)$/);
		if (!pair) return;
		event.preventDefault();
		const { latitude: lat, longitude: lon } = fields;
		lat.set(Number(pair[1]));
		lon.set(Number(pair[2]));
	}
</script>

<FormDialog
	{form}
	{title}
	description={m.settings_depot_help()}
	hidden={{ id: base ? String(base.id) : "", version: shown.version }}
	done={m.settings_depot_saved()}
	bind:open={shown.open}
>
	{#snippet trigger(props)}
		{#if depot}
			<Button {...props} variant="ghost" size="icon-sm" aria-label={title}>
				<PencilIcon />
			</Button>
		{:else}
			<Button {...props} variant="outline" size="sm">
				<PlusIcon data-icon="inline-start" />{title}
			</Button>
		{/if}
	{/snippet}
	<Field.FieldGroup>
		<TextField
			field={fields.name}
			label={m.settings_column_name()}
			value={base?.name}
			autocomplete="off"
		/>
		<TextField
			field={fields.address}
			label={m.settings_depot_address()}
			value={base?.address}
			autocomplete="off"
		/>
		<div class="grid grid-cols-2 gap-3" onpaste={pastePoint}>
			<NumberField
				field={fields.latitude}
				label={m.settings_depot_latitude()}
				value={base?.latitude}
				min={-90}
				max={90}
				step="any"
			/>
			<NumberField
				field={fields.longitude}
				label={m.settings_depot_longitude()}
				value={base?.longitude}
				min={-180}
				max={180}
				step="any"
			/>
		</div>
		{#if pin || address?.trim()}
			<Button
				href={`https://www.google.com/maps/search/?api=1&query=${pin ?? encodeURIComponent(address ?? "")}`}
				target="_blank"
				rel="noreferrer"
				variant="outline"
				size="sm"
				class="self-start"
			>
				<MapPinIcon data-icon="inline-start" />{pin
					? m.settings_depot_check()
					: m.settings_depot_find()}
			</Button>
		{/if}
		<CheckboxField
			field={fields.confirmed}
			label={m.settings_depot_confirm()}
			checked={confirmed === location}
			onvalue={(checked) => (confirmed = checked ? location : undefined)}
		/>
	</Field.FieldGroup>
</FormDialog>
