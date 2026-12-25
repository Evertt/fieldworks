<!--
	@component
	A long form that's refused, for `first-problem.svelte.spec.ts`: the answer (`refused`) comes when
	the submission is over, as a remote form's issues do. Its last fields have more than one control:
	a list whose submitted inputs are hidden, a pad to draw on, and one with nothing to correct it.
-->
<script lang="ts">
	import SignaturePad from "#lib/components/form/signature-pad.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";

	let { refused, answered }: { refused: string[]; answered: Promise<void> } = $props();
	let pending = $state(0);
	let wrong = $state<string[]>([]);

	const issues = (name: string) => (wrong.includes(name) ? [{ message: `${name} is wrong` }] : []);

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		pending++;
		await answered;
		wrong = refused;
		pending--;
	}
</script>

<form {onsubmit}>
	{#each ["Customer", "Contact", "Address"] as name (name)}
		<div data-slot="field" style="height: 900px">
			<input type="hidden" aria-invalid={wrong.includes(name)} />
			<input aria-label={name} aria-invalid={wrong.includes(name)} />
		</div>
	{/each}
	<Field.Field data-invalid={wrong.includes("Units") || undefined}>
		<ol>
			{#each { length: 100 } as _, i (i)}
				<li style="height: 40px">
					<input type="checkbox" hidden /><button type="button">Up</button>
				</li>
			{/each}
		</ol>
		<button type="button" data-problem-focus>Add units</button>
		<Field.FieldError errors={issues("Units")} />
	</Field.Field>
	<SignaturePad label="Signature" invalid={wrong.includes("Signature")} />
	<Field.Field data-invalid={wrong.includes("Site") || undefined}>
		<button type="button" disabled>Choose a customer first</button>
		<Field.FieldError errors={issues("Site")} />
	</Field.Field>
	<Field.FieldError errors={issues("Version")} />
	<SubmitButton {pending}>Save</SubmitButton>
</form>
