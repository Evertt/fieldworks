<!--
	@component
	Where stock is: the warehouse, or one of the tenant's other places. Nothing for a tenant that only
	has its warehouse, which is then the place.
-->
<script lang="ts">
	import type { ComponentProps } from "svelte";

	import SelectField from "#lib/components/form/select-field.svelte";

	let {
		field,
		label,
		places,
		value,
	}: Pick<ComponentProps<typeof SelectField>, "field" | "label"> & {
		places: { id: number; name: string }[];
		value?: string;
	} = $props();
</script>

{#if places.length}
	<SelectField
		{field}
		{label}
		{value}
		options={[
			{ value: "", label: m.materials_warehouse() },
			...places.map((place) => ({ value: String(place.id), label: place.name })),
		]}
	/>
{/if}
