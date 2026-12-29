<script lang="ts">
	import type { RemoteFormField } from "$app/server";

	import FormField from "./form-field.svelte";
	import { withoutValue } from "./line-items.svelte.ts";

	let {
		field,
		label,
		value,
		onvalue,
		...rest
	}: {
		field: RemoteFormField<number>;
		label: string;
		/** The initial value, e.g. of the record being edited. */
		value?: number | null;
		/** Keeps what's typed, for a row of `lineItems()`: `value` is then the row's, not the field's. */
		onvalue?: (value: number | null) => void;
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
		{const attributes = $derived({
			id,
			min: rest.min,
			max: rest.max,
			step: rest.step,
			readonly: rest.readonly,
			class: "tabular-nums",
			inputmode: Number.isInteger(rest.step ?? 1) ? ("numeric" as const) : ("decimal" as const),
		})}
		{#if onvalue}
			<Input
				{...attributes}
				{...withoutValue(field.as("number"))}
				bind:value={() => value ?? null, onvalue}
			/>
		{:else}
			<Input {...attributes} {...field.as("number", value ?? undefined)} />
		{/if}
	{/snippet}
</FormField>
