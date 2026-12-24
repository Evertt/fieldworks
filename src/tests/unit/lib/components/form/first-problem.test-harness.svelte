<!--
	@component
	A long form that's refused, for `first-problem.svelte.spec.ts`: the answer (`refused`) comes when
	the submission is over, as a remote form's issues do.
-->
<script lang="ts">
	import { toFirstProblem } from "#lib/components/form/first-problem.svelte.ts";

	let { refused, answered }: { refused: string[]; answered: Promise<void> } = $props();
	let pending = $state(0);
	let wrong = $state<string[]>([]);

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		pending++;
		await answered;
		wrong = refused;
		pending--;
	}
</script>

<form {onsubmit} {@attach toFirstProblem(() => pending)}>
	{#each ["Customer", "Contact", "Address"] as name (name)}
		<div data-slot="field" style="height: 900px">
			<input type="hidden" aria-invalid={wrong.includes(name)} />
			<input aria-label={name} aria-invalid={wrong.includes(name)} />
		</div>
	{/each}
	<button>Save</button>
</form>
