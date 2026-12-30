<script lang="ts">
	import { provideVisitEdits } from "#lib/shells/engineer/visit-edits.svelte.ts";
	import { assistedTime } from "#routes/(mobile)/(engineer)/my/[number]/assisted-time.svelte.ts";

	let { saved, discard, review }: { saved: () => void; discard: () => void; review: () => string } =
		$props();
	const edit = provideVisitEdits(
		() => {},
		() => {},
	);
	const assisted = assistedTime({
		orderId: () => 1,
		review: () => review(),
		saved: () => saved(),
		discard: () => discard(),
	});
</script>

<form {@attach assisted.register} {...assisted.form.enhance(({ submit }) => assisted.save(submit))}>
	<input type="hidden" name="orderId" value="1" />
	<input type="hidden" name="day" value="2026-12-29" />
	<input type="hidden" name="workStart" value="" />
	<input type="hidden" name="workEnd" value="" />
	<input type="hidden" name="laborBasis" value="[0,null]" />
	<input type="hidden" name="travelToMinutes" value="20" />
	<input type="hidden" name="travelBackMinutes" value="0" />
	<input type="hidden" name="distanceBack" value="0" />
	<input name="distanceTo" aria-label="Distance" value="14" />
	<button type="submit">Save time</button>
	{#if assisted.uncertain()}
		<button type="button" onclick={assisted.checkSaved}>Check</button>
	{/if}
</form>

{#if edit()}<p>Unresolved</p>
	<button type="button" onclick={() => edit()?.discard()}>Discard</button>{/if}
