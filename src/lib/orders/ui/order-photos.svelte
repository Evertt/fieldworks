<!--
	@component
	An order's photos, as every shell shows them: square thumbnails in a row that wraps, each a link
	to the photo in full in a new tab. Each is served by `/photos/<id>` to whoever may read the photo
	(`servePhoto()`), never at a public URL. A photo the viewer may delete (`deletable`, the access
	registry's say) has a button that asks first, then deletes it (`deletePhoto`).
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { assignPhoto, deletePhoto } from "../photos.remote.ts";
	import type { OrderPhoto } from "../photos.ts";
	import PhotoFields, { type PhotoOptions } from "./photo-fields.svelte";

	let {
		photos,
		units = [],
		options,
		editable = false,
	}: {
		photos: readonly OrderPhoto[];
		units?: readonly { id: number; serialNumber: string }[];
		options?: PhotoOptions;
		editable?: boolean;
	} = $props();

	const groups = $derived.by(() => {
		const entries = photos.map((photo, index) => ({
			photo,
			index,
			point: photo.point ?? options?.points.find((p) => p.photoIds.includes(photo.id)),
		}));
		return [
			...Map.groupBy(entries, ({ photo, point }) =>
				[photo.internal, photo.unitId, point?.id].join("/"),
			),
		].map(([key, items]) => {
			const { photo, point } = items[0];
			const unit = units.find((u) => u.id === photo.unitId);
			const title = [
				photo.internal && m.orders_photo_internal(),
				unit?.serialNumber ?? m.orders_photo_order(),
				point?.text,
			]
				.filter(Boolean)
				.join(" · ");
			const href = unit && options?.source(unit.id, point?.id);
			return {
				key,
				items,
				title,
				href,
				show: !!unit || photo.internal || entries.some((e) => e.photo.unitId),
			};
		});
	});
	let selected = $state<number>();
	const shown = new ShownRecord(() => photos.find((p) => p.id === selected));
	const form = $derived(assignPhoto.for(shown.key));

	/** The photo the dialog asks about, by its place among them (from 1). */
	let asking = $state<{ id: number; number: number } | null>(null);
	let open = $state(false);
</script>

{#each groups as group (group.key)}
	<div class="space-y-2" data-photo-group>
		{#if group.show}
			<h4 class="text-sm font-medium wrap-anywhere">
				{#if group.href}<a class="text-primary underline underline-offset-4" href={group.href}
						>{group.title}</a
					>
				{:else}{group.title}{/if}
			</h4>
		{/if}
		<ul class="grid grid-cols-3 gap-2 sm:grid-cols-5" data-order-photos>
			{#each group.items as { photo, index } (photo.id)}
				{const src = $derived(resolve("/photos/[id]", { id: String(photo.id) }))}
				{const number = $derived(formatNumber(index + 1))}
				<li class="relative">
					<a
						href={src}
						target="_blank"
						rel="noopener"
						class="block overflow-hidden rounded-md border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
						aria-label={m.orders_photo_open({ number })}
					>
						<img
							{src}
							alt={m.orders_photo_alt({ number })}
							loading="lazy"
							class="aspect-square w-full object-cover"
							data-order-photo={photo.id}
						/>
					</a>
					{#if photo.deletable}
						<Button
							type="button"
							variant="secondary"
							size="icon"
							class="absolute top-1 right-1 rounded-full"
							aria-label={m.orders_photo_delete({ number })}
							data-delete-photo={photo.id}
							onclick={() => {
								asking = { id: photo.id, number: index + 1 };
								open = true;
							}}
						>
							<Trash2Icon />
						</Button>
					{/if}
					{#if photo.phase}
						<p class="mt-1 text-xs font-medium">
							{photo.phase === "before" ? m.orders_photo_before() : m.orders_photo_after()}
						</p>
					{/if}
					{#if photo.caption}<p class="mt-1 text-sm wrap-anywhere">{photo.caption}</p>{/if}
					{#if editable && options && photo.version !== undefined}
						<Button
							type="button"
							class="min-h-11 w-full"
							variant="ghost"
							aria-label={m.orders_photo_edit({ number })}
							onclick={() => {
								selected = photo.id;
								shown.open = true;
							}}
							data-edit-photo={photo.id}
						>
							<PencilIcon />{m.common_edit()}
						</Button>
					{/if}
				</li>
			{/each}
		</ul>
	</div>
{/each}
{#if options && shown.record}
	<FormDialog
		{form}
		bind:open={shown.open}
		hidden={{
			id: String(shown.record.id),
			orderId: String(options.orderId),
			version: shown.version,
		}}
		title={m.orders_photo_edit({
			number: formatNumber(photos.findIndex((p) => p.id === shown.record?.id) + 1),
		})}
		done={m.orders_photo_saved()}
	>
		{#key shown.key}
			<PhotoFields fields={form.fields} {options} photo={shown.record} />
		{/key}
	</FormDialog>
{/if}

<ConfirmDialog
	bind:open
	form={deletePhoto}
	hidden={{ id: asking ? String(asking.id) : undefined }}
	title={m.orders_photo_delete_title({ number: formatNumber(asking?.number ?? 1) })}
	description={m.orders_photo_delete_description()}
	confirmLabel={m.common_delete()}
	confirmIcon={Trash2Icon}
	destructive
	done={m.orders_photo_deleted()}
/>
