<script lang="ts">
	import type { RemoteFormField } from "$app/server";

	import FormField from "./form-field.svelte";
	import { withoutValue } from "./line-items.svelte.ts";

	let {
		field,
		label,
		value,
		onvalue,
		type = "text",
		multiline = false,
		...rest
	}: {
		field: RemoteFormField<string>;
		label: string;
		/** The initial value, e.g. of the record being edited. */
		value?: string | null;
		/** Keeps what's typed, for a row of `lineItems()`: `value` is then the row's, not the field's. */
		onvalue?: (value: string) => void;
		type?: "text" | "email" | "tel" | "url" | "date" | "time" | "password";
		/** Render a textarea instead of an input. */
		multiline?: boolean;
		description?: string;
		placeholder?: string;
		autocomplete?: HTMLInputElement["autocomplete"];
		class?: string;
	} = $props();
</script>

<FormField {label} issues={field.issues()} description={rest.description} class={rest.class}>
	{#snippet children({ id })}
		{#if onvalue}
			<Input
				{id}
				placeholder={rest.placeholder}
				autocomplete={rest.autocomplete}
				{...withoutValue(field.as(type))}
				bind:value={() => value ?? "", onvalue}
			/>
		{:else if multiline}
			<Textarea {id} placeholder={rest.placeholder} {...field.as("text", value ?? undefined)} />
		{:else}
			<Input
				{id}
				placeholder={rest.placeholder}
				autocomplete={rest.autocomplete}
				{...field.as(type, value ?? undefined)}
			/>
		{/if}
	{/snippet}
</FormField>
