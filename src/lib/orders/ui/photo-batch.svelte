<script lang="ts">
	import ImageUpIcon from "@lucide/svelte/icons/image-up";
	import { untrack } from "svelte";
	import { toast } from "svelte-sonner";
	import * as v from "valibot";

	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import { formatNumber } from "#lib/i18n/index.ts";
	import { id } from "#lib/schema.ts";
	import { visitForm } from "#lib/shells/engineer/visit-edits.svelte.ts";

	import { photoFields } from "../photo-schema.ts";
	import { addPhotos } from "../photos.remote.ts";
	import { MAX_PHOTOS } from "../photos.ts";
	import PhotoFields, { type PhotoOptions } from "./photo-fields.svelte";
	import PhotoPicker from "./photo-picker.svelte";

	let {
		orderId,
		options,
		visit,
		size,
		start,
		done,
	}: {
		orderId: number;
		options?: PhotoOptions;
		visit: boolean;
		size: "default" | "lg";
		start: { unitId?: number; pointId?: number };
		done: () => void;
	} = $props();

	const picked = v.object({
		...photoFields,
		id: id(),
		photos: v.pipe(v.optional(v.array(v.file()), []), v.nonEmpty(m.orders_photos_none_chosen)),
	});
	const batch = $props.id();
	const form = $derived(addPhotos.for(options ? batch : String(orderId)).preflight(picked));
	let shrinking = $state(false);
	let picker = $state<ReturnType<typeof PhotoPicker>>();
	export function busy() {
		return !!(
			shrinking ||
			form.pending ||
			form.fields.photos.value()?.length ||
			form.fields.caption.value()
		);
	}
	function clear() {
		picker?.clear();
		done();
	}
	const edit = untrack(() =>
		visit
			? visitForm({
					part: "photos",
					label: () => m.orders_photos(),
					pending: () => shrinking || form.pending,
					dirty: () => !!form.fields.photos.value()?.length,
					discard: clear,
				})
			: undefined,
	);
</script>

<form
	{@attach edit?.register}
	{...form.enhance(async ({ submit }) => {
		if (form.pending > 1 || shrinking) return;
		if (!(await (edit ? edit.save(submit) : submitted(submit)))) return;
		clear();
		toast.success(m.orders_photos_added());
	})}
	enctype="multipart/form-data"
	class="flex flex-col gap-3"
	data-add-photos
>
	<input {...form.fields.id.as("hidden", String(orderId))} />
	{#if options}
		<div class="flex flex-col gap-3" inert={!!form.pending}>
			<PhotoFields
				{options}
				fields={form.fields}
				{start}
				lookupPhoto={visit && form.fields.photos.value()?.length === 1
					? form.fields.photos.value()?.[0]
					: undefined}
			/>
		</div>
	{/if}
	<PhotoPicker
		disabled={!!form.pending}
		bind:this={picker}
		bind:shrinking
		onchange={() => {
			if (form.submitted) void form.validate({ preflightOnly: true });
		}}
		field={form.fields.photos}
		label={m.orders_photos_to_add()}
		description={m.orders_photos_add_description({ max: formatNumber(MAX_PHOTOS) })}
	/>
	<Field.FieldError errors={form.fields.issues()} />
	<div>
		<SubmitButton
			variant="outline"
			{size}
			class={size === "lg" ? "h-12 w-full" : undefined}
			icon={ImageUpIcon}
			pending={form.pending}
			disabled={shrinking}
		>
			{m.orders_photos_upload()}
		</SubmitButton>
	</div>
</form>
