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
	import LabelReader, { canReadLabel } from "#lib/components/label-reader.svelte";
	import { locales } from "#lib/paraglide/runtime.js";

	import type { assignPhoto } from "../photos.remote.ts";
	import type { OrderPhoto } from "../photos.ts";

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

	// Only a chosen unit and an explicit phase can supply a customer caption.
	// Keep the private point label out, even when it identifies a clear pair.
	const suggestion = $derived.by(() => {
		if (!unit || missingUnit || missingPoint) return;
		const serial = unit.serialNumber;
		switch (fields.phase.value() ?? photo?.phase) {
			case "before":
				return m.orders_photo_caption_before({ serial });
			case "after":
				return m.orders_photo_caption_after({ serial });
		}
	});
	let copied = $state(
		untrack(() => {
			if (!photo?.caption || !unit || !photo.phase) return;
			const serial = unit.serialNumber;
			const label =
				photo.phase === "before" ? m.orders_photo_caption_before : m.orders_photo_caption_after;
			return locales.some((locale) => photo.caption === label({ serial }, { locale }))
				? photo.caption
				: undefined;
		}),
	);
	function resetSuggestion() {
		if (copied && (fields.caption.value() ?? photo?.caption) === copied) fields.caption.set("");
		copied = undefined;
	}

	function choose(value: string) {
		resetSuggestion();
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
		onchange={resetSuggestion}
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
	{#if suggestion && !(fields.caption.value() ?? photo?.caption)}
		<Button
			type="button"
			variant="outline"
			class="h-auto min-h-11 wrap-anywhere whitespace-normal"
			onclick={() => {
				if (!suggestion) return;
				copied = suggestion;
				fields.caption.set(suggestion);
			}}>{m.orders_photo_use_caption({ caption: suggestion })}</Button
		>
	{/if}
{/if}
