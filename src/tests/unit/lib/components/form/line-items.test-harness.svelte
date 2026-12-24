<!--
	@component
	A form with rows of every field component that keeps a row's value (`onvalue`), for
	`line-items.fields.svelte.spec.ts`.
-->
<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import { lineItems } from "#lib/components/form/line-items.svelte.ts";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import { fakeField } from "./fake-form.ts";

	const units = ["pcs", "m"].map((value) => ({ value, label: value }));
	const row = (name: string) => ({
		name,
		quantity: 1 as number | null,
		unit: "pcs",
		optional: false,
	});
	const lines = lineItems(() => [row("a"), row("b"), row("c")]);
	let submitted = $state("");
</script>

<form
	onsubmit={(event) => {
		event.preventDefault();
		submitted = JSON.stringify([...new FormData(event.currentTarget)].map(String));
	}}
>
	{#each lines.rows as line, i (line.key)}
		<fieldset>
			<legend>Line {i + 1}</legend>
			<TextField
				field={fakeField(`lines[${i}].name`)}
				label="Name"
				value={line.name}
				onvalue={(value) => (line.name = value)}
			/>
			<NumberField
				field={fakeField(`lines[${i}].quantity`)}
				label="Quantity"
				step={0.01}
				value={line.quantity}
				onvalue={(value) => (line.quantity = value)}
			/>
			<SelectField
				field={fakeField(`lines[${i}].unit`)}
				label="Unit"
				options={units}
				value={line.unit}
				onvalue={(value) => (line.unit = value)}
			/>
			<CheckboxField
				field={fakeField(`lines[${i}].optional`)}
				label="Optional"
				checked={line.optional}
				onvalue={(value) => (line.optional = value)}
			/>
			<button type="button" onclick={() => lines.remove(i)}>Remove</button>
		</fieldset>
	{/each}
	<button>Save</button>
	<button type="button" onclick={() => lines.restart()}>Restart</button>
</form>
<output>{submitted}</output>
