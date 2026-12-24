<script lang="ts">
	import type { RemoteFormField } from "$app/server";

	import FormField from "./form-field.svelte";

	let {
		field,
		label,
		value,
		...rest
	}: {
		field: RemoteFormField<number>;
		label: string;
		/** The initial value, e.g. of the record being edited. */
		value?: number | null;
		min?: number;
		max?: number;
		step?: number | "any";
		/** Shown and sent, but not to change. */
		readonly?: boolean;
		description?: string;
		class?: string;
	} = $props();
</script>

<FormField {label} issues={field.issues()} description={rest.description} class={rest.class}>
	{#snippet children({ id })}
		<Input
			{id}
			min={rest.min}
			max={rest.max}
			step={rest.step}
			readonly={rest.readonly}
			class="tabular-nums"
			inputmode={Number.isInteger(rest.step ?? 1) ? "numeric" : "decimal"}
			{...field.as("number", value ?? undefined)}
		/>
	{/snippet}
</FormField>
