<script lang="ts" module>
	import type { PhotoPoint } from "../extensions.ts";
	export interface PhotoOptions {
		orderId: number;
		owner: string;
		units: readonly {
			id: number;
			serialNumber: string;
			model?: string;
			site: { id: number; name?: string };
		}[];
		points: readonly PhotoPoint[];
		source: (unitId: number, pointId?: number) => string;
	}
</script>

<script lang="ts">
	import { untrack } from "svelte";

	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import type { assignPhoto } from "../photos.remote.ts";
	import type { OrderPhoto } from "../photos.ts";
	import LabelReader, { canReadLabel } from "./label-reader.svelte";

	let {
		options,
		fields,
		photo,
		lookupPhoto,
		start,
	}: {
		options: PhotoOptions;
		fields: Pick<
			typeof assignPhoto.fields,
			"unitId" | "siteId" | "pointId" | "phase" | "caption" | "internal" | "owner"
		>;
		photo?: OrderPhoto;
		lookupPhoto?: File;
		start?: { unitId?: number; pointId?: number };
	} = $props();

	let unit = $state.raw(
		untrack(() => options.units.find((u) => u.id === (photo?.unitId ?? start?.unitId))),
	);
	let pointId = $state(
		untrack(() =>
			photo ? options.points.find((p) => p.photoIds.includes(photo.id))?.id : start?.pointId,
		),
	);
	let internal = $state(untrack(() => photo?.internal ?? false));
	const points = $derived(options.points.filter((p) => p.unitId === unit?.id));
	const missingUnit = $derived(
		unit && !options.units.some((u) => u.id === unit?.id && u.site.id === unit?.site.id),
	);
	const missingPoint = $derived(pointId && !points.some((p) => p.id === pointId));
	const units = $derived(
		options.units.map((u) => ({ value: String(u.id), label: u.serialNumber })),
	);
	const choices = $derived(points.map((p) => ({ value: String(p.id), label: p.text })));

	function choose(value: string) {
		unit = options.units.find((u) => String(u.id) === value);
		pointId = undefined;
	}
</script>

<input {...fields.owner.as("hidden", options.owner)} />
<input {...fields.siteId.as("hidden", String(unit?.site.id ?? ""))} />
{#if canReadLabel && lookupPhoto && units.length}
	{#key lookupPhoto}
		<LabelReader
			photo={lookupPhoto}
			assigned={!!unit}
			entries={options.units.map((item) => ({
				id: item.id,
				name: [item.serialNumber, item.model, item.site.name].filter(Boolean).join(" · "),
				serial: item.serialNumber,
				model: item.model,
			}))}
			onchoose={(id) => choose(String(id))}
		/>
	{/key}
{/if}
<div class="grid min-w-0 grid-cols-2 gap-3">
	{#if units.length || missingUnit}
		<SelectField
			field={fields.unitId}
			label={m.orders_photo_unit()}
			placeholder={m.orders_photo_order()}
			options={missingUnit
				? [
						{ value: String(unit?.id), label: m.orders_photo_source_changed() },
						...units.filter((u) => u.value !== String(unit?.id)),
					]
				: units}
			value={String(unit?.id ?? "")}
			onvalue={choose}
		/>
	{/if}
	<SelectField
		field={fields.phase}
		label={m.orders_photo_phase()}
		placeholder={m.orders_photo_no_phase()}
		options={[
			{ value: "before", label: m.orders_photo_before() },
			{ value: "after", label: m.orders_photo_after() },
		]}
		value={photo?.phase}
	/>
</div>
{#if choices.length || missingPoint}
	<SelectField
		field={fields.pointId}
		label={m.orders_photo_point()}
		placeholder={m.orders_photo_no_point()}
		options={missingPoint
			? [{ value: String(pointId), label: m.orders_photo_source_changed() }, ...choices]
			: choices}
		value={String(pointId ?? "")}
		onvalue={(value) => (pointId = value ? Number(value) : undefined)}
	/>
{/if}
{#if missingPoint || missingUnit}
	<p class="text-sm text-destructive">{m.orders_photo_source_changed()}</p>
{/if}
<CheckboxField
	field={fields.internal}
	label={m.orders_photo_internal()}
	checked={internal}
	onvalue={(value) => (internal = value)}
/>
{#if !internal}
	<TextField
		field={fields.caption}
		label={m.orders_photo_caption()}
		value={photo?.caption}
		description={unit ? m.orders_photo_shared_unit() : m.orders_photo_shared_order()}
	/>
{/if}
