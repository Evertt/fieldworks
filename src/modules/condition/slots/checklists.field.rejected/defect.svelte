<!--
	@component
	Below a rejected point of a unit's checklist on the engineer portal (`checklists.field.rejected`,
	the checklists module's `api/extensions.ts`), while it's a draft: the point's defect on NEN 2767's
	scales, its severity ("ernst"), extent ("omvang") and intensity ("intensiteit") as chips, the
	score they give it, and photos of it. Saved with its button; the photos already saved show with a
	button that takes each off. When the checklist is completed, the defect is the condition's.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import SaveIcon from "@lucide/svelte/icons/save";
	import XIcon from "@lucide/svelte/icons/x";
	import { toast } from "svelte-sonner";

	import FilterChips from "#lib/components/filter-chips.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { formatNumber } from "#lib/i18n/index.ts";
	import { visitForm, watchSignedWork } from "#lib/shells/engineer/visit-edits.svelte.ts";

	import { extentLabel } from "../../display.ts";
	import {
		getFieldPointDefect,
		removeFieldPointPhoto,
		saveFieldPointDefectForm,
	} from "../../engineer/field-condition.remote.ts";
	import { conditionLabels } from "../../labels.ts";
	import {
		type DefectIntensity,
		defectIntensities,
		defectScore,
		type DefectSeverity,
		defectSeverities,
		extentClass,
		extentClasses,
		extentLimits,
		extentPresets,
	} from "../../nen2767.ts";
	import { MAX_DEFECT_PHOTOS } from "../../photos.ts";
	import DefectPhotosPicker from "../../ui/defect-photos-picker.svelte";
	import ScoreBadge from "../../ui/score-badge.svelte";

	let { number, equipmentId, pointId }: { number: string; equipmentId: number; pointId: number } =
		$props();

	const data = $derived(await getFieldPointDefect({ number, equipmentId, pointId }));
	const form = $derived(saveFieldPointDefectForm.for(`${pointId}`));

	// A remark or another answer can refresh this point while the engineer is grading it.
	// Keep their picks through those refreshes, until saved or deliberately discarded.
	interface Grade {
		severity: DefectSeverity | null;
		extent: number | null;
		intensity: DefectIntensity | null;
	}
	let draft = $state<Grade>();
	const original = $derived({
		severity: data.defect?.severity ?? null,
		extent: data.defect?.extent ?? null,
		intensity: data.defect?.intensity ?? null,
	});
	watchSignedWork(m.portal_condition_changed, () => [
		original,
		data.photos.map(({ id }) => id).sort(),
	]);
	const { severity, extent, intensity } = $derived(draft ?? original);
	function choose(change: Partial<Grade>) {
		const next = { severity, extent, intensity, ...change };
		draft = differs(next) ? next : undefined;
	}
	function differs(grade: Grade) {
		return (
			grade.severity !== original.severity ||
			grade.extent !== original.extent ||
			grade.intensity !== original.intensity
		);
	}
	let photos = $state<File[]>([]);

	/** The extent, once it's a whole percentage from 1 to 100. */
	const percent = $derived(
		extent !== null &&
			Number.isInteger(extent) &&
			extent >= extentLimits.min &&
			extent <= extentLimits.max
			? extent
			: null,
	);
	const score = $derived(
		severity && percent !== null && intensity
			? defectScore({ severity, extent: percent, intensity })
			: null,
	);
	const dirty = $derived((draft && differs(draft)) || photos.length > 0);
	const saved = $derived(!!data.defect && !dirty);
	const edit = visitForm({
		label: m.condition_point_defect_title,
		point: () => pointId,
		dirty: () => dirty,
		pending: () => form.pending,
		canSave: () => !!score,
		discard() {
			draft = undefined;
			photos = [];
		},
	});
	const id = $props.id();
</script>

{#if data.canChange}
	<form
		{@attach edit.register}
		{...form.enhance(async ({ submit }) => {
			const sent = draft;
			const included = photos;
			if (!(await edit.save(submit))) return;
			if (draft === sent) draft = undefined;
			if (photos === included) photos = [];
			toast.success(m.condition_point_defect_saved_toast());
		})}
		class="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3"
		aria-labelledby="{id}-title"
		data-point-defect={pointId}
	>
		<div class="flex items-center justify-between gap-2">
			<h4 class="text-sm font-semibold" id="{id}-title">{m.condition_point_defect_title()}</h4>
			<ScoreBadge {score} />
		</div>
		<input {...form.fields.number.as("hidden", number)} />
		<input {...form.fields.equipmentId.as("hidden", String(equipmentId))} />
		<input {...form.fields.pointId.as("hidden", String(pointId))} />
		<input {...form.fields.severity.as("hidden", severity ?? "")} />
		<input {...form.fields.extent.as("hidden", extent === null ? "" : String(extent))} />
		<input {...form.fields.intensity.as("hidden", intensity ?? "")} />
		<FilterChips
			label={m.condition_defect_severity()}
			tiles
			class="flex flex-wrap [&>button]:grow [&>button]:px-2! [&>span]:basis-full"
			showLabel
			options={defectSeverities.map((value) => ({
				value,
				label: conditionLabels.label("defectSeverity", value),
			}))}
			value={severity}
			onchange={(value) => choose({ severity: value as DefectSeverity | null })}
			data-defect-severity
		/>
		<FilterChips
			label={m.condition_defect_extent()}
			tiles
			class="flex flex-wrap [&>button]:grow [&>span]:basis-full"
			showLabel
			options={extentClasses.map((value) => ({
				value: String(extentPresets[value]),
				label: extentLabel(value),
			}))}
			value={percent === null ? null : String(extentPresets[extentClass(percent)])}
			onchange={(value) => choose({ extent: value === null ? null : Number(value) })}
			data-defect-extent
		/>
		<div class="flex flex-wrap items-center gap-2">
			<Label for="{id}-extent" class="text-sm">{m.condition_extent_percent_label()}</Label>
			<Input
				id="{id}-extent"
				type="number"
				inputmode="numeric"
				min={extentLimits.min}
				max={extentLimits.max}
				step={1}
				class="h-10 w-24"
				bind:value={() => extent, (value) => choose({ extent: value ?? null })}
				data-extent-percent
			/>
			{#if percent !== null}
				<span class="text-sm text-muted-foreground">{extentLabel(extentClass(percent))}</span>
			{/if}
		</div>
		<FilterChips
			label={m.condition_defect_intensity()}
			tiles
			class="flex flex-wrap [&>button]:grow [&>span]:basis-full"
			showLabel
			options={defectIntensities.map((value) => ({
				value,
				label: conditionLabels.label("defectIntensity", value),
			}))}
			value={intensity}
			onchange={(value) => choose({ intensity: value as DefectIntensity | null })}
			data-defect-intensity
		/>
		{#each [form.fields.severity, form.fields.extent, form.fields.intensity] as field, index (index)}
			{#each field.issues() ?? [] as issue (issue.message)}
				<p class="text-sm text-destructive">{issue.message}</p>
			{/each}
		{/each}
		{#if data.photos.length}
			<ul class="flex flex-wrap gap-2" aria-label={m.condition_photos()}>
				{#each data.photos as photo, index (photo.id)}
					{const src = $derived(
						resolve("/(mobile)/(engineer)/(modules)/condition/photos/[id]", {
							id: String(photo.id),
						}),
					)}
					<li class="relative">
						<img
							{src}
							alt={m.condition_photo_alt({ number: formatNumber(index + 1) })}
							class="size-16 rounded-md border object-cover"
							data-defect-photo={photo.id}
						/>
						<Button
							type="button"
							variant="secondary"
							size="icon-sm"
							class="absolute -top-1 -right-1 rounded-full"
							aria-label={m.condition_photo_remove({ number: formatNumber(index + 1) })}
							onclick={() =>
								ran(
									removeFieldPointPhoto({ number, equipmentId, pointId, photoId: photo.id }),
									m.condition_photo_remove_failed(),
								)}
						>
							<XIcon />
						</Button>
					</li>
				{/each}
			</ul>
		{/if}
		<DefectPhotosPicker
			field={form.fields.photos}
			bind:photos
			max={MAX_DEFECT_PHOTOS - data.photos.length}
		/>
		<Button
			type="submit"
			variant={saved ? "outline" : "default"}
			class="h-auto min-h-11 whitespace-normal"
			disabled={!score || saved || !!form.pending}
		>
			<SaveIcon data-icon="inline-start" />
			{saved ? m.condition_point_defect_saved() : m.condition_point_defect_save()}
		</Button>
	</form>
{/if}
