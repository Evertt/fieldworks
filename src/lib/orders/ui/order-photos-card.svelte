<!--
	@component
	Keep the picker that owns each draft mounted while another upload is in flight.
	On a refusal its original selection and photos are still there to correct.
-->
<script lang="ts">
	import { lineItems } from "#lib/components/form/line-items.svelte.ts";

	import type { OrderPhoto } from "../photos.ts";
	import OrderPhotos from "./order-photos.svelte";
	import PhotoBatch from "./photo-batch.svelte";
	import type { PhotoOptions } from "./photo-fields.svelte";

	let {
		orderId,
		photos,
		internalPhotos = [],
		units = [],
		canAdd,
		options,
		visit = false,
		description,
		size = "default",
	}: {
		orderId: number;
		photos: readonly OrderPhoto[];
		internalPhotos?: readonly OrderPhoto[];
		units?: readonly { id: number; serialNumber: string }[];
		canAdd: boolean;
		options?: PhotoOptions;
		visit?: boolean;
		description?: string;
		size?: "default" | "lg";
	} = $props();

	interface Batch {
		unitId?: number;
		pointId?: number;
		form?: ReturnType<typeof PhotoBatch>;
	}
	const batches = lineItems<Batch>(() => [{}]);

	export function choose(unitId: number, pointId?: number) {
		for (let i = batches.rows.length - 1; i >= 0; i--) {
			if (!batches.rows[i].form?.busy()) batches.remove(i);
		}
		batches.add({ unitId, pointId });
	}
	function done(key: string) {
		if (!options) return;
		const index = batches.rows.findIndex((row) => row.key === key);
		if (index !== -1) batches.remove(index);
		if (!batches.rows.length) batches.restart();
	}
</script>

<Card.Root data-photos-card id="photos">
	<Card.Header>
		<Card.Title>{m.orders_photos()}</Card.Title>
		{#if description}
			<Card.Description>{description}</Card.Description>
		{/if}
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if photos.length || internalPhotos.length}
			<OrderPhotos photos={[...photos, ...internalPhotos]} {units} {options} editable={canAdd} />
		{:else}
			<p class="text-sm text-muted-foreground">{m.orders_photos_none()}</p>
		{/if}
		{#if canAdd}
			{#each batches.rows.toReversed() as batch (batch.key)}
				<PhotoBatch
					bind:this={batch.form}
					{orderId}
					{visit}
					{options}
					{size}
					start={batch}
					done={() => done(batch.key)}
				/>
			{/each}
		{/if}
	</Card.Content>
</Card.Root>
